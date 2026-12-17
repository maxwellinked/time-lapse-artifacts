import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";

const exec = promisify(execFile);
const repository = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFile(join(repository, path), "utf8");

const SOURCE = "2ec2ff325edffc171e942148c8123b00940f7a32";
const CROISSANT = "98d913b7e143c6298c6581c9d13ea7239a5350ee";
const ACCESS = "steps.access.outputs.available == 'true'";
const TOKEN_ENV = "${{ secrets.HF_TOKEN }}";
const TOKEN = "hf_fixtureTokenValue0123456789";
const BASIC = Buffer.from(`hf:${TOKEN}`).toString("base64");
// Every job that needs Hugging Face access fails with this one line when HF_TOKEN is absent.
const TOKEN_REQUIRED =
  "::error::HF_TOKEN secret is required: both Hugging Face datasets are gated (manual approval). " +
  "Add a read token as the repository secret HF_TOKEN.";
// Hugging Face git needs Basic auth (hf:<token>). The value is built in-step, masked first and kept in env only.
const AUTH_PRELUDE = [
  `basic="$(printf 'hf:%s' "$HF_TOKEN" | base64 -w0)"`,
  `echo "::add-mask::$basic"`,
  `export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://huggingface.co/.extraheader GIT_CONFIG_VALUE_0="Authorization: Basic $basic"`,
  "unset HF_TOKEN basic",
  "",
].join("\n");
const HF_STEPS = [
  "Fetch immutable Hugging Face metadata and pointer objects",
  "Fetch accepted recording projection revisions when present",
  "Fetch accepted photograph selection source",
  // Only git runs here: a few requests for every blob the later steps read.
  "Fetch the full history of every named Hugging Face revision",
  "Verify the current index against the hash-bound v2.1.1 release",
  "Check photograph projection and exact retained image identities",
  "Check published work-photograph access against source metadata",
  "Check pinned migration, retained displays and historical evidence",
  // Only git runs here: the next step runs the fetched test code without the token.
  "Fetch accepted source ledger guard tests",
];
const CURRENT_INPUTS = ["metadata.csv", "SHA256SUMS", "SCHEMA.md", "Work_Identity/works.csv", "Work_Identity/work_record_links.csv"];

const unquote = (value) => value.replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");

// Reads the layout these workflows use: two-space indentation, block-style
// steps, env and with maps, and `run:` as one line or a `|` literal block.
function parseWorkflow(text) {
  const lines = text.split("\n");
  const jobs = new Map();
  let job = null, step = null, map = null, run = null;
  const flush = () => {
    if (run) step.run = `${run.lines.join("\n").replace(/\n+$/, "")}\n`;
    run = null;
  };
  for (let index = lines.indexOf("jobs:") + 1; index > 0 && index < lines.length; index += 1) {
    let line = lines[index];
    if (run) {
      if (line.trim() === "" || line.startsWith("          ")) {
        run.lines.push(line.slice(10));
        continue;
      }
      flush();
    }
    const header = line.match(/^ {2}([\w-]+):$/);
    if (header) {
      job = { name: header[1], steps: [] };
      jobs.set(job.name, job);
      step = map = null;
      continue;
    }
    const item = line.match(/^ {6}- (.*)$/);
    if (job && item) {
      step = { env: {} };
      job.steps.push(step);
      map = null;
      line = `        ${item[1]}`;
    }
    if (!step) continue;
    if (map && line.startsWith("          ")) {
      const [, key, value] = line.trim().match(/^([\w-]+):\s*(.*)$/);
      step[map][key] = unquote(value);
      continue;
    }
    const field = line.match(/^ {8}([\w-]+):\s*(.*)$/);
    if (!field) {
      if (line.trim()) step = null;
      continue;
    }
    map = null;
    const [, key, value] = field;
    assert.ok(!value.startsWith("{"), `flow mappings are not used in workflow steps: ${line}`);
    if (key === "run" && value === "|") run = { lines: [] };
    else if (value === "" && (key === "env" || key === "with")) step[(map = key)] = step[key] ?? {};
    else step[key] = unquote(value);
  }
  flush();
  return jobs;
}

async function workflows() {
  const site = await read(".github/workflows/validate-site.yml");
  const previews = await read(".github/workflows/generate-previews.yml");
  return { site, previews, siteJobs: parseWorkflow(site), previewJobs: parseWorkflow(previews) };
}

const stepNamed = (job, name) => {
  const step = job.steps.find((candidate) => candidate.name === name);
  assert.ok(step, `step ${name} exists in job ${job.name}`);
  return step;
};

async function sandbox(t) {
  const root = await mkdtemp(join(tmpdir(), "tla-workflow-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = join(root, "bin"), log = join(root, "calls.jsonl");
  await mkdir(bin);
  // Fake git and curl record argv, the git auth environment and any header read from stdin.
  const fake = (body) => `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
const stdin = args.includes("@-") ? fs.readFileSync(0, "utf8") : null;
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ command: require("node:path").basename(process.argv[1]), args, stdin,
  count: process.env.GIT_CONFIG_COUNT ?? null, key: process.env.GIT_CONFIG_KEY_0 ?? null,
  header: process.env.GIT_CONFIG_VALUE_0 ?? null, token: process.env.HF_TOKEN ?? null }) + "\\n");
${body}
`;
  await writeFile(join(bin, "git"), fake(`
const show = args.indexOf("show");
if (show >= 0) process.stdout.write("fixture " + args[show + 1] + "\\n");
if (args.includes("ls-remote")) process.stdout.write("0000000000000000000000000000000000000000\\trefs/heads/main\\n");
`));
  await writeFile(join(bin, "curl"), fake(`process.stdout.write("200");`));
  await chmod(join(bin, "git"), 0o755);
  await chmod(join(bin, "curl"), 0o755);
  const calls = async () => {
    try {
      return (await readFile(log, "utf8")).trim().split("\n").filter(Boolean).map(JSON.parse);
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  };
  return { root, bin, calls };
}

// Runs a step's `run:` text the way GitHub runs a step without `shell:` on Linux (bash -e).
async function runStep(box, script, { cwd = repository, env = {} } = {}) {
  assert.ok(!script.includes("${{"), "executed run blocks contain no workflow expressions");
  const file = join(box.root, `step-${Math.random().toString(16).slice(2)}.sh`);
  const files = { GITHUB_OUTPUT: "output", GITHUB_ENV: "env", GITHUB_STEP_SUMMARY: "summary" };
  for (const name of Object.values(files)) await writeFile(join(box.root, name), "");
  const fullEnv = {
    PATH: `${box.bin}:${process.env.PATH}`, HOME: box.root, RUNNER_TEMP: box.root,
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
    ...Object.fromEntries(Object.entries(files).map(([key, name]) => [key, join(box.root, name)])),
    ...env,
  };
  await writeFile(file, script);
  let code = 0, stdout = "", stderr = "";
  try {
    ({ stdout, stderr } = await exec("bash", ["--noprofile", "--norc", "-e", file], { cwd, env: fullEnv, timeout: 30000 }));
  } catch (error) {
    ({ stdout = "", stderr = "" } = error);
    code = error.code;
    assert.equal(typeof code, "number", `step ran: ${error.message}`);
  }
  const output = {};
  for (const [key, name] of Object.entries(files)) output[key] = await readFile(join(box.root, name), "utf8");
  return { code, stdout, stderr, ...output };
}

test("validate job adds the three offline --check commands and needs no Hugging Face token", async () => {
  const { siteJobs } = await workflows();
  const validate = siteJobs.get("validate");
  const runs = validate.steps.map((step) => step.run).filter(Boolean);
  const native = runs.indexOf("node tools/build-native-companions.mjs --check");
  assert.deepEqual(runs.slice(native, native + 4), [
    "node tools/build-native-companions.mjs --check",
    "node tools/build-current-index.mjs --check",
    "node tools/build-projection-registry.mjs --check",
    "node tools/apply-static-notices.mjs --check",
  ]);
  assert.ok(runs.includes("node tools/validate.mjs"));
  assert.equal(validate.steps[0].uses, "actions/checkout@v4");
  assert.equal(validate.steps[0].with["fetch-depth"], "0", "the freeze checks need full history");
  for (const step of validate.steps) {
    assert.equal(step.env.HF_TOKEN, undefined, "the required validate job stays offline");
    assert.doesNotMatch(JSON.stringify(step), /secrets\.|huggingface\.co/);
  }
});

test("pinned reproduction fails with the token-required error and a step summary when HF_TOKEN is absent", async (t) => {
  const { siteJobs } = await workflows();
  const job = siteJobs.get("pinned-reproduction");
  assert.equal(job.steps[0].uses, "actions/checkout@v4");
  assert.equal(job.steps[0].with["fetch-depth"], "0");
  // Code fetched from Hugging Face runs in this job: keep the GitHub token out of .git/config.
  assert.equal(job.steps[0].with["persist-credentials"], "false");
  const access = job.steps[1];
  assert.equal(access.id, "access");
  assert.equal(access.name, "Check approved Hugging Face access");
  assert.deepEqual(access.env, { HF_TOKEN: TOKEN_ENV });
  const box = await sandbox(t);
  for (const env of [{}, { HF_TOKEN: "" }]) {
    const result = await runStep(box, access.run, { env });
    assert.equal(result.code, 1);
    assert.ok(result.stdout.split("\n").includes(TOKEN_REQUIRED), result.stdout);
    assert.equal(result.GITHUB_OUTPUT, "available=false\n");
    assert.match(result.GITHUB_STEP_SUMMARY, /^### .*\n\n.*HF_TOKEN/);
  }
  const granted = await runStep(box, access.run, { env: { HF_TOKEN: TOKEN } });
  assert.equal(granted.code, 0);
  assert.equal(granted.GITHUB_OUTPUT, "available=true\n");
  assert.equal(granted.GITHUB_STEP_SUMMARY, "");
  assert.ok(!(granted.stdout + granted.stderr).includes(TOKEN));
});

test("every later pinned-reproduction step needs access; only Hugging Face steps receive the token", async () => {
  const { siteJobs } = await workflows();
  const job = siteJobs.get("pinned-reproduction");
  const later = job.steps.slice(2);
  assert.ok(later.length >= HF_STEPS.length + 2);
  for (const step of later) assert.equal(step.if, ACCESS, `${step.name} is gated on approved access`);
  assert.deepEqual(later.filter((step) => step.env.HF_TOKEN).map((step) => step.name).sort(), [...HF_STEPS].sort());
  for (const step of later) {
    const usesSource = /git [^\n]*"\$HF_SOURCE_ROOT" (fetch|show)|python3 -B tools\/|build-current-index\.mjs --check --/.test(step.run);
    if (!usesSource) {
      assert.deepEqual(step.env, {}, `${step.name} gets no token`);
      continue;
    }
    assert.ok(HF_STEPS.includes(step.name), `${step.name} reads the gated source and is listed`);
    assert.deepEqual(step.env, { HF_TOKEN: TOKEN_ENV });
    assert.ok(step.run.startsWith(AUTH_PRELUDE), `${step.name} masks the derived value before any git call`);
    for (const name of ["GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0"]) assert.ok(step.run.includes(name));
  }
  // Both Python replays read lazily fetched blobs, so they carry the auth environment too.
  for (const replay of ["tools/test-photo-selection-reproduction.py", "tools/test-pinned-reproduction.py"]) {
    const step = later.find((candidate) => candidate.run.includes(replay));
    assert.ok(step?.run.startsWith(AUTH_PRELUDE), replay);
  }
  // pip runs without any Hugging Face credential in its environment.
  const pip = later.find((step) => /pip install/.test(step.run ?? ""));
  assert.ok(pip, "Pillow is installed in its own step");
  assert.deepEqual(pip.env, {});
  assert.doesNotMatch(pip.run, /HF_|GIT_CONFIG/);
});

test("the Git auth prelude sends Basic auth only to huggingface.co and never exposes the token", async (t) => {
  const box = await sandbox(t);
  // The real git resolves the URL-scoped header from the environment.
  const result = await runStep(box, `${AUTH_PRELUDE}
git config --get-urlmatch http.extraheader https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts
printf 'token:%s basic:%s\\n' "\${HF_TOKEN-unset}" "\${basic-unset}"
git config --get-urlmatch http.extraheader https://example.com/ || echo other-host:none
git config --get-urlmatch http.extraheader https://huggingface.co.example/ || echo lookalike:none
`, { env: { HF_TOKEN: TOKEN, PATH: process.env.PATH } });
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split("\n"), [
    `::add-mask::${BASIC}`,
    `Authorization: Basic ${BASIC}`,
    "token:unset basic:unset",
    "other-host:none",
    "lookalike:none",
  ]);
  assert.ok(!(result.stdout + result.stderr).includes(TOKEN));
});

test("fetch and verify steps fetch both v2.1.1 pins and give every git call the masked auth environment", async (t) => {
  const { siteJobs } = await workflows();
  const job = siteJobs.get("pinned-reproduction");
  const box = await sandbox(t);
  const env = { HF_TOKEN: TOKEN, HF_SOURCE_ROOT: join(box.root, "source") };
  for (const name of HF_STEPS.slice(0, 3)) {
    const result = await runStep(box, stepNamed(job, name).run, { env });
    assert.equal(result.code, 0, `${name}: ${result.stderr}`);
    assert.ok(result.stdout.startsWith(`::add-mask::${BASIC}\n`));
  }
  const fetches = (await box.calls()).filter((call) => call.args.includes("fetch"));
  assert.ok(fetches.length >= 3);
  assert.ok(fetches[0].args.includes(SOURCE) && fetches[0].args.includes(CROISSANT), "2ec2ff3 and 98d913b are fetched");
  for (const revision of ["253e2ad859ea93b183110f19b5bbd78fc0bd6289", "dcfe6cb22fe20bc6677464875f2333600f32bf64", "12d5713326886bc18669f2a5c571c4fe7ac1fb73"]) {
    assert.ok(fetches[0].args.includes(revision), `existing pin ${revision} is still fetched`);
  }

  const verify = stepNamed(job, "Verify the current index against the hash-bound v2.1.1 release");
  const result = await runStep(box, verify.run, { env });
  assert.equal(result.code, 1, "fixture bytes must be refused by the croissant hash gate");
  assert.match(result.stderr, /Croissant hash authority mismatch/);
  assert.doesNotMatch(result.stderr, /Usage|Give all six inputs/);
  const inputs = join(box.root, "current-index-inputs");
  assert.equal(await readFile(join(inputs, "croissant.json"), "utf8"), `fixture ${CROISSANT}:croissant.json\n`);
  for (const path of CURRENT_INPUTS) {
    assert.equal(await readFile(join(inputs, path.replaceAll("/", "__")), "utf8"), `fixture ${SOURCE}:${path}\n`);
  }
  assert.match(verify.run, /node tools\/build-current-index\.mjs --check --croissant "\$inputs\/croissant\.json" --metadata "\$inputs\/metadata\.csv" \\\n\s+--works "\$inputs\/Work_Identity__works\.csv" --links "\$inputs\/Work_Identity__work_record_links\.csv" \\\n\s+--sha256sums "\$inputs\/SHA256SUMS" --schema "\$inputs\/SCHEMA\.md"/);
  const shows = (await box.calls()).filter((call) => call.args.includes("show")).map((call) => call.args.at(-1));
  assert.deepEqual(shows, [`${CROISSANT}:croissant.json`, ...CURRENT_INPUTS.map((path) => `${SOURCE}:${path}`)]);

  for (const call of await box.calls()) {
    assert.deepEqual([call.count, call.key, call.header], ["1", "http.https://huggingface.co/.extraheader", `Authorization: Basic ${BASIC}`]);
    assert.equal(call.token, null, "git never inherits HF_TOKEN itself");
    assert.ok(!JSON.stringify(call.args).includes(TOKEN) && !JSON.stringify(call.args).includes(BASIC), "no credential in argv");
  }
});

// A step that holds HF_TOKEN may run only this repository's own code: no `cd`, no
// interpreter on anything but tools/ or inline `node -p`, and git show writes only
// into $RUNNER_TEMP. Code fetched from Hugging Face runs in a step without the token.
const REPOSITORY_CODE = [/^node tools\/[\w.-]+\.mjs(\s|$)/, /^node -p '/, /^python3 -B tools\/[\w.-]+\.py(\s|$)/];
const INTERPRETER = /(?:^|[;&|(]|\$\(|\b(?:then|do|else)\s)\s*((?:python[\d.]*|node|bash|sh|zsh|perl|ruby|deno|bun|npx|npm|pip[\d.]*|source|\.|exec|eval|env)\s[^\n]*)/gm;
const LEDGER_DIRECTORY = "accepted-source-wall-clock-tests";
const LEDGER_FILES = ["wall_clock_declarations.py", "create_wall_clock_ledger.py", "test_wall_clock_declarations.py"];
const LEDGER_TESTS = [
  "tools.test_wall_clock_declarations.WallClockDeclarationTests.test_authoring_rejects_unsafe_output_paths_and_symlinks",
  "tools.test_wall_clock_declarations.WallClockDeclarationTests.test_unsafe_or_mismatched_receipt_fails",
];

// The env GitHub gives a step: its `env:` map with the secret resolved to the fixture token.
const stepEnv = (step) => Object.fromEntries(Object.entries(step.env).map(([key, value]) => [key, value === TOKEN_ENV ? TOKEN : value]));

test("no step that holds HF_TOKEN runs code fetched from Hugging Face", async () => {
  const { siteJobs, previewJobs } = await workflows();
  let checked = 0;
  for (const jobs of [siteJobs, previewJobs]) {
    for (const job of jobs.values()) {
      for (const step of job.steps.filter((candidate) => candidate.env.HF_TOKEN)) {
        checked += 1;
        const run = step.run ?? "";
        const where = `${job.name}/${step.name}`;
        assert.equal(step.uses, undefined, `${where} runs no action with the token`);
        assert.doesNotMatch(run, /(^|[\s;&|(])(cd|pushd)\s/m, `${where} never changes into another directory`);
        assert.doesNotMatch(run, /\b(PYTHONPATH|PYTHONSTARTUP|PYTHONHOME|NODE_OPTIONS|NODE_PATH|BASH_ENV|ENV|PATH|LD_PRELOAD)=/, `${where} keeps the interpreter search paths`);
        assert.doesNotMatch(run, /git [^\n]*\bshow\b[^\n]*\|/, `${where} never pipes fetched bytes into a command`);
        for (const [, call] of run.matchAll(INTERPRETER)) {
          assert.ok(REPOSITORY_CODE.some((pattern) => pattern.test(call)), `${where} runs only repository code with the token: ${call}`);
        }
        for (const line of run.split("\n").filter((candidate) => /\bgit\b[^\n]*\bshow\b/.test(candidate))) {
          const variable = line.match(/> "\$(\w+)\/[^"]*"$/)?.[1];
          assert.ok(variable, `${where} writes git show output only to a file: ${line}`);
          assert.match(run, new RegExp(`(^|\\s)${variable}="\\$RUNNER_TEMP/`, "m"), `${where} writes fetched files under $RUNNER_TEMP`);
        }
      }
    }
  }
  assert.ok(checked >= HF_STEPS.length + 3, "every token-bearing step was checked");
});

// A blob-less partial clone fetches each blob it lacks with its own request when it is
// read. The replays read hundreds, which hit the Hugging Face request quota (HTTP 429).
// Hugging Face also refused one request that wanted 4,347 blobs ("expected 'packfile'"),
// so the step asks for commits, at most 8 per request, as earlier accepted fetches did.
test("a few requests fetch the full history of every Hugging Face commit this repository names", async (t) => {
  const { siteJobs } = await workflows();
  const job = siteJobs.get("pinned-reproduction");
  const names = job.steps.map((step) => step.name);
  const prefetch = stepNamed(job, HF_STEPS[3]);
  assert.ok(names.indexOf(HF_STEPS[3]) > names.indexOf(HF_STEPS[2]), "it runs after every fetch of commits and trees");
  for (const reader of HF_STEPS.slice(4)) {
    assert.ok(names.indexOf(HF_STEPS[3]) < names.indexOf(reader), `it runs before ${reader}`);
  }
  const fetchLines = prefetch.run.split("\n").filter((line) => /\bgit\b[^\n]*\sfetch\s/.test(line));
  assert.equal(fetchLines.length, 1, "one fetch command");
  assert.match(fetchLines[0], /^\s*xargs -n 8 git /, "at most 8 commits per request");
  assert.match(fetchLines[0], /\s--no-filter\s/, "the fetch brings blobs");
  // The tips are already present without blobs: without --refetch git would skip them.
  assert.match(fetchLines[0], /\s--refetch\s/, "the fetch ignores the commits already present");

  const box = await sandbox(t);
  const gitEnv = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
  const git = async (cwd, ...args) => (await exec("git", args, { cwd, env: gitEnv })).stdout.trim();
  const commit = async (message) => {
    await git(hub, "add", ".");
    await git(hub, "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", message);
    return git(hub, "rev-parse", "HEAD");
  };
  const hub = join(box.root, "hub"), clone = join(box.root, "clone"), site = join(box.root, "site");
  await mkdir(hub);
  await git(hub, "init", "-q", "-b", "main");
  await git(hub, "config", "uploadpack.allowFilter", "true");
  await git(hub, "config", "uploadpack.allowAnySHA1InWant", "true");
  const main = [];
  for (const n of [1, 2, 3]) {
    await writeFile(join(hub, "metadata.csv"), `v${n}\n`);
    await writeFile(join(hub, "SCHEMA.md"), `s${n}\n`);
    main.push(await commit(`c${n}`));
  }
  // Ten side branches from the first commit: with the main tip, eleven independent tips.
  const sides = [];
  for (let n = 1; n <= 10; n += 1) {
    await git(hub, "checkout", "-q", "-b", `side-${n}`, main[0]);
    await writeFile(join(hub, "side.txt"), `side ${n}\n`);
    sides.push(await commit(`side ${n}`));
  }
  await git(box.root, "init", "-q", clone);
  await git(clone, "remote", "add", "origin", `file://${hub}`);
  await git(clone, "fetch", "-q", "--filter=blob:none", "--no-tags", "origin", main[2], ...sides);
  // The browser repository names the first and last main commits, every side tip and
  // one commit the hub does not have. It does not name the middle main commit.
  await git(box.root, "init", "-q", site);
  await writeFile(join(site, "receipt.json"), `${JSON.stringify({
    base: main[0], source: main[2], sides, other: "0123456789abcdef0123456789abcdef01234567",
  }, null, 2)}\n`);
  await git(site, "add", "receipt.json");

  const trace = join(box.root, "trace");
  const env = { HF_TOKEN: TOKEN, HF_SOURCE_ROOT: clone, PATH: process.env.PATH, GIT_TRACE: trace };
  const first = await runStep(box, prefetch.run, { cwd: site, env });
  assert.equal(first.code, 0, first.stderr);
  assert.ok(first.stdout.startsWith(`::add-mask::${BASIC}\n`));
  // Blobs of named commits: v1, s1, v3, s3 and ten side files.
  assert.match(first.stdout, /^Named Hugging Face commits: 12; independent tips: 11; blobs missing: 14$/m);
  assert.match(first.stdout, /^Blobs still missing: 0$/m);
  assert.ok(!(first.stdout + first.stderr).includes(TOKEN));
  const fetches = (await readFile(trace, "utf8")).split("\n").filter((line) => /built-in: git .*\bfetch\b/.test(line));
  assert.equal(fetches.length, 2, "eleven tips take two requests");
  const tips = new Set([main[2], ...sides]);
  const wanted = fetches.flatMap((line) => line.match(/\b[0-9a-f]{40}\b/g) ?? []);
  assert.ok(fetches.every((line) => (line.match(/\b[0-9a-f]{40}\b/g) ?? []).length <= 8));
  assert.deepEqual(new Set(wanted), tips, "only the independent tips are wanted");

  // With the remote gone, the whole fetched history reads: nothing is left to fetch lazily.
  await git(clone, "remote", "set-url", "origin", `file://${join(box.root, "gone")}`);
  for (const [index, sha] of main.entries()) {
    assert.equal(await git(clone, "show", `${sha}:metadata.csv`), `v${index + 1}`);
  }
  for (const [index, sha] of sides.entries()) assert.equal(await git(clone, "show", `${sha}:side.txt`), `side ${index + 1}`);

  // A second run has nothing to fetch and makes no request (the remote is gone).
  await writeFile(trace, "");
  const second = await runStep(box, prefetch.run, { cwd: site, env });
  assert.equal(second.code, 0, second.stderr);
  assert.match(second.stdout, /^Named Hugging Face commits: 12; independent tips: 11; blobs missing: 0$/m);
  assert.equal((await readFile(trace, "utf8")).split("\n").filter((line) => /built-in: git .*\bfetch\b/.test(line)).length, 0);
});

test("the accepted source ledger guards fetch with the token and run the fetched code in a step without it", async (t) => {
  const { siteJobs } = await workflows();
  const job = siteJobs.get("pinned-reproduction");
  const ledger = job.steps.filter((step) => (step.run ?? "").includes(LEDGER_DIRECTORY));
  assert.ok(ledger.length >= 1);
  const executes = ledger.filter((step) => /python3/.test(step.run));
  assert.equal(executes.length, 1, "one step runs the fetched Hugging Face tests");
  const [check] = executes;
  assert.deepEqual(check.env, {}, "the step that runs fetched Hugging Face code has no HF_TOKEN in env");
  assert.doesNotMatch(check.run, /HF_TOKEN|GIT_CONFIG|extraheader|basic|secrets\.|\bgit\b/, "and no git auth or git call");

  const checkout = async (box, receipts) => {
    const root = join(box.root, "checkout");
    await mkdir(join(root, "data"), { recursive: true });
    for (const [name, sourceRevision] of Object.entries(receipts)) {
      await writeFile(join(root, "data", name), `${JSON.stringify({ schemaVersion: 1, sourceRevision }, null, 2)}\n`);
    }
    return root;
  };
  // A fake python3 records how it was started and whether any process from the
  // step shell down to itself still carries the token or the git auth value.
  const python = async (box) => {
    await writeFile(join(box.bin, "python3"), `#!${process.execPath}
const fs = require("node:fs");
const secrets = ${JSON.stringify([TOKEN, BASIC])};
const carried = (environ) => environ.split("\\0").filter((entry) => /^(HF_TOKEN|GIT_CONFIG_(COUNT|PARAMETERS|KEY_\\d+|VALUE_\\d+))=/.test(entry) ||
  secrets.some((secret) => entry.includes(secret))).map((entry) => entry.split("=")[0]);
const ancestors = [];
let proc = fs.existsSync("/proc/self/environ");
for (let pid = process.ppid; proc && pid > 1 && pid !== ${process.pid};) {
  try {
    ancestors.push(carried(fs.readFileSync("/proc/" + pid + "/environ", "latin1")));
    const stat = fs.readFileSync("/proc/" + pid + "/stat", "utf8");
    pid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
  } catch { proc = false; }
}
const files = fs.existsSync("tools") ? fs.readdirSync("tools").sort().map((name) => [name, fs.readFileSync("tools/" + name, "utf8")]) : null;
fs.appendFileSync(${JSON.stringify(join(box.root, "python.jsonl"))}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(),
  own: carried(Object.entries(process.env).map(([key, value]) => key + "=" + value).join("\\0")), proc, ancestors, files }) + "\\n");
`);
    await chmod(join(box.bin, "python3"), 0o755);
    return async () => {
      try {
        return (await readFile(join(box.root, "python.jsonl"), "utf8")).trim().split("\n").filter(Boolean).map(JSON.parse);
      } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
      }
    };
  };
  const runLedger = async (box, cwd) => {
    const results = [];
    for (const step of ledger) {
      results.push(await runStep(box, step.run, { cwd, env: { ...stepEnv(step), HF_SOURCE_ROOT: join(box.root, "source") } }));
      if (results.at(-1).code) break;
    }
    return results;
  };

  const confirmed = "c8a93d435ebd3e32f6041611102df59e09c84942", additive = "08cff299256b152828b69e261ad9d791dbc2376d";
  for (const [receipts, revision] of [[{ "source-refresh.json": additive, "confirmed-work-refresh.json": confirmed }, confirmed],
    [{ "source-refresh.json": additive }, additive]]) {
    const box = await sandbox(t);
    const pythonCalls = await python(box);
    const results = await runLedger(box, await checkout(box, receipts));
    for (const result of results) {
      assert.equal(result.code, 0, result.stderr);
      assert.ok(!(result.stdout + result.stderr).includes(TOKEN));
    }
    const [run, ...more] = await pythonCalls();
    assert.equal(more.length, 0, "the fetched tests run once");
    assert.deepEqual(run.own, [], "the fetched code gets no token or git auth in its own environment");
    if (process.platform === "linux") assert.equal(run.proc, true, "the step shell's /proc environ was read");
    if (run.proc) {
      assert.ok(run.ancestors.length >= 1);
      for (const carried of run.ancestors) assert.deepEqual(carried, [], "no process above the fetched code holds the token or git auth");
    }
    assert.equal(run.cwd, await realpath(join(box.root, LEDGER_DIRECTORY)));
    assert.deepEqual(run.args, ["-B", "-m", "unittest", ...LEDGER_TESTS]);
    assert.deepEqual(run.files, [...LEDGER_FILES].sort().map((name) => [name, `fixture ${revision}:tools/${name}\n`]));
    const gits = (await box.calls()).filter((call) => call.command === "git");
    assert.deepEqual(gits.map((call) => call.args), LEDGER_FILES.map((name) => ["-C", join(box.root, "source"), "show", `${revision}:tools/${name}`]));
    for (const call of gits) {
      assert.deepEqual([call.count, call.key, call.header], ["1", "http.https://huggingface.co/.extraheader", `Authorization: Basic ${BASIC}`]);
      assert.equal(call.token, null);
    }
  }

  // Without the receipts the guards are skipped, as before; a malformed revision fails before any git call.
  for (const [receipts, code] of [[{}, 0], [{ "source-refresh.json": "not-a-revision" }, 1]]) {
    const box = await sandbox(t);
    const pythonCalls = await python(box);
    const results = await runLedger(box, await checkout(box, receipts));
    assert.equal(results.at(-1).code === 0 ? 0 : 1, code, results.at(-1).stderr);
    assert.deepEqual(await box.calls(), []);
    assert.deepEqual(await pythonCalls(), []);
  }

  assert.deepEqual(ledger.map((step) => step.name), [
    "Fetch accepted source ledger guard tests",
    "Check accepted source ledger path and symlink guards on Linux",
  ]);
  assert.ok(HF_STEPS.includes(ledger[0].name) && !HF_STEPS.includes(ledger[1].name));
  assert.equal(job.steps.indexOf(ledger[1]), job.steps.indexOf(ledger[0]) + 1, "the check runs right after the fetch");
});

test("hf-access keeps only the Basic-auth git check and passes credentials outside argv", async (t) => {
  const { siteJobs } = await workflows();
  const job = siteJobs.get("hf-access");
  assert.equal(job.steps.length, 1);
  const [step] = job.steps;
  assert.deepEqual(step.env, { HF_TOKEN: TOKEN_ENV });
  const box = await sandbox(t);
  const missing = await runStep(box, step.run, { env: { HF_TOKEN: "" } });
  assert.equal(missing.code, 1);
  assert.ok(missing.stdout.split("\n").includes(TOKEN_REQUIRED));
  assert.deepEqual(await box.calls(), []);

  const granted = await runStep(box, step.run, { env: { HF_TOKEN: TOKEN } });
  assert.equal(granted.code, 0, granted.stdout + granted.stderr);
  const lines = granted.stdout.trim().split("\n");
  assert.equal(lines[0], `::add-mask::${BASIC}`, "the derived value is masked before it is used");
  assert.ok(!granted.stdout.includes(TOKEN));
  const calls = await box.calls();
  const curls = calls.filter((call) => call.command === "curl"), gits = calls.filter((call) => call.command === "git");
  assert.equal(curls.length, 2);
  assert.equal(gits.length, 2, "one Basic-auth ls-remote per dataset, no bearer attempt");
  for (const call of curls) assert.equal(call.stdin, `Authorization: Bearer ${TOKEN}\n`);
  for (const call of gits) {
    assert.deepEqual(call.args.slice(0, 1), ["ls-remote"]);
    assert.equal(call.header, `Authorization: Basic ${BASIC}`);
  }
  assert.deepEqual(gits.map((call) => call.args[1]), [
    "https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts",
    "https://huggingface.co/datasets/maxwellinked/time-lapse-artifacts-derived",
  ]);
  for (const call of calls) {
    assert.ok(!JSON.stringify(call.args).includes(TOKEN) && !JSON.stringify(call.args).includes(BASIC), "no credential in argv");
  }
});

test("secrets.HF_TOKEN appears only as step env, never inside a run block", async () => {
  const { site, previews, siteJobs, previewJobs } = await workflows();
  for (const [text, jobs] of [[site, siteJobs], [previews, previewJobs]]) {
    for (const job of jobs.values()) {
      for (const step of job.steps) {
        assert.ok(!(step.run ?? "").includes("secrets."), `${job.name}/${step.name} run block`);
        for (const [key, value] of Object.entries(step.env)) {
          if (value.includes("secrets.HF_TOKEN")) assert.deepEqual([key, value], ["HF_TOKEN", TOKEN_ENV]);
        }
      }
    }
    for (const line of text.split("\n").filter((candidate) => candidate.includes("secrets.HF_TOKEN"))) {
      assert.match(line, /^ {10}HF_TOKEN: \$\{\{ secrets\.HF_TOKEN \}\}$/);
    }
  }
});

test("generate-previews gives HF_TOKEN only to the access check and the preview generator", async () => {
  const { previews, previewJobs } = await workflows();
  const steps = previewJobs.get("previews").steps;
  const names = steps.map((step) => step.name);
  assert.deepEqual(steps.filter((step) => step.env.HF_TOKEN).map((step) => step.name),
    ["Check approved Hugging Face access", "Generate late-stage motion previews"]);
  for (const step of steps.filter((candidate) => candidate.env.HF_TOKEN)) assert.deepEqual(step.env, { HF_TOKEN: TOKEN_ENV });
  assert.ok(names.indexOf("Install FFmpeg") < names.indexOf("Check approved Hugging Face access"));
  assert.ok(names.indexOf("Check approved Hugging Face access") < names.indexOf("Generate late-stage motion previews"));
  assert.equal(stepNamed(previewJobs.get("previews"), "Generate late-stage motion previews").run,
    "node tools/generate-previews.mjs --concurrency 6");
  const provenance = stepNamed(previewJobs.get("previews"), "Capture encoder toolchain provenance").run;
  assert.match(provenance, /\n {2}sha256sum data\/current\/records\.json previews\/current-manifest\.json tools\/hf-download\.mjs tools\/current-media\.mjs\n/);
  // The run strings other tests assert stay byte-identical.
  for (const text of ["run: node tools/generate-previews.mjs --concurrency 6", "run: node tools/generate-record-anchors.mjs",
    "run: REQUIRE_PREVIEWS=1 node tools/validate.mjs", "run: bash tools/publish-previews.sh", "- tools/generate-record-anchors.mjs"]) {
    assert.ok(previews.includes(text), text);
  }
  const site = await read(".github/workflows/validate-site.yml");
  assert.ok(site.includes("if: github.event_name != 'push'\n        run: REQUIRE_PREVIEWS=1 node tools/validate.mjs"));
});

test("generate-previews push paths cover the layered inputs but not the bot-written status files", async () => {
  const { previews } = await workflows();
  const block = previews.match(/\n {4}paths:\n((?: {6}- .*\n)+)/)?.[1];
  assert.ok(block, "push paths block");
  const paths = block.trim().split("\n").map((line) => line.trim().slice(2));
  for (const path of [".github/workflows/generate-previews.yml", "data/records.json", "tools/generate-previews.mjs",
    "tools/preview-media.mjs", "tools/generate-record-anchors.mjs", "tools/publish-previews.sh", "tools/validate.mjs",
    "data/current/records.json", "data/projections.json", "tools/current-media.mjs", "tools/hf-download.mjs"]) {
    assert.ok(paths.includes(path), path);
  }
  assert.ok(!paths.includes("previews/current-manifest.json"), "loop guard");
  assert.ok(!paths.includes("assets/record-anchors/current-manifest.json"), "loop guard");
  assert.ok(!paths.some((path) => path.includes("*")));
});

test("the preview access check sets REQUIRE_NO_PENDING only with a token and fails while gated previews are pending", async (t) => {
  const { previewJobs } = await workflows();
  const access = stepNamed(previewJobs.get("previews"), "Check approved Hugging Face access");
  const box = await sandbox(t);
  const checkout = join(box.root, "checkout");
  await mkdir(join(checkout, "previews"), { recursive: true });
  const manifest = (pending) => writeFile(join(checkout, "previews/current-manifest.json"), `${JSON.stringify({ pending }, null, 2)}\n`);
  const pendingEntry = { integrityReference: "x", reason: "source_requires_approved_hf_access" };

  await manifest({ "tla-0000000000000001": pendingEntry, "tla-0000000000000002": pendingEntry });
  const granted = await runStep(box, access.run, { cwd: checkout, env: { HF_TOKEN: TOKEN } });
  assert.equal(granted.code, 0);
  assert.equal(granted.GITHUB_ENV, "REQUIRE_NO_PENDING=1\n");
  assert.ok(!(granted.stdout + granted.stderr).includes(TOKEN));

  const blocked = await runStep(box, access.run, { cwd: checkout, env: { HF_TOKEN: "" } });
  assert.equal(blocked.code, 1);
  assert.ok(blocked.stdout.split("\n").includes(TOKEN_REQUIRED), blocked.stdout);
  assert.equal(blocked.GITHUB_ENV, "");

  await manifest({});
  const idle = await runStep(box, access.run, { cwd: checkout, env: {} });
  assert.equal(idle.code, 0);
  assert.equal(idle.GITHUB_ENV, "");
  assert.match(idle.stdout, /^::notice /m);

  await writeFile(join(checkout, "previews/current-manifest.json"), "not json\n");
  assert.notEqual((await runStep(box, access.run, { cwd: checkout, env: {} })).code, 0, "an unreadable status fails closed");

  const pending = Object.keys(JSON.parse(await read("previews/current-manifest.json")).pending).length;
  const real = await runStep(box, access.run, { env: {} });
  assert.equal(real.code, pending ? 1 : 0, "the committed status decides whether the token is required");
});
