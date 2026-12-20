/**
 * Resolve the Bun pinned by `package.json` `packageManager`, whatever Bun the
 * host PATH provides. Release and certificate entry points use this so the
 * packed archive bytes match the pinned runtime CI installs.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

export function pinnedBunVersion(packageJson: string): string {
  const parsed: unknown = JSON.parse(packageJson);
  const manager =
    typeof parsed === "object" && parsed !== null && "packageManager" in parsed
      ? parsed.packageManager
      : undefined;
  const match = typeof manager === "string" ? /^bun@(\d+\.\d+\.\d+)$/.exec(manager) : null;
  if (!match?.[1]) {
    throw new Error(
      `package.json packageManager must pin an exact bun@x.y.z (got ${JSON.stringify(manager)})`,
    );
  }
  return match[1];
}

export function capture(
  command: string,
  args: Array<string>,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const result = spawnSync(command, args, { encoding: "utf8", env });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (${result.status}): ${result.stderr.trim()}`,
    );
  }
  return result.stdout.trimEnd();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type PinnedBunResolution = {
  path: string;
  hostVersion: string;
  fetched: boolean;
};

function resolvePinnedBun(
  version: string,
  scratch: string,
  env: NodeJS.ProcessEnv,
): PinnedBunResolution {
  let hostVersion: string;
  try {
    hostVersion = capture("bun", ["--version"], env);
  } catch (error) {
    throw new Error(
      `could not read the active Bun version (pinned Bun is ${version}): ${errorMessage(error)}`,
      { cause: error },
    );
  }
  if (hostVersion === version) {
    return { path: env.PATH ?? "", hostVersion, fetched: false };
  }
  // `bunx bun@<version>` fetches the pinned binary into Bun's own cache (never
  // the checkout); its execPath is the binary to put first on PATH.
  let binary: string | undefined;
  try {
    binary = capture("bunx", [`bun@${version}`, "-e", "console.log(process.execPath)"], env)
      .split("\n")
      .at(-1);
  } catch (error) {
    throw new Error(
      `could not fetch pinned Bun ${version} (active Bun is ${hostVersion}); refusing to fall back to PATH: ${errorMessage(error)}`,
      { cause: error },
    );
  }
  if (!binary) {
    throw new Error(
      `could not locate pinned Bun ${version} (active Bun is ${hostVersion}); refusing to fall back to PATH`,
    );
  }
  symlinkSync(binary, join(scratch, "bun"));
  symlinkSync(binary, join(scratch, "bunx"));
  const path = env.PATH ? `${scratch}${delimiter}${env.PATH}` : scratch;
  let resolved: string;
  try {
    resolved = capture("bun", ["--version"], { ...env, PATH: path });
  } catch (error) {
    throw new Error(
      `could not run fetched pinned Bun ${version} (${binary}): ${errorMessage(error)}`,
      { cause: error },
    );
  }
  if (resolved !== version) {
    throw new Error(
      `pinned Bun ${version} resolved to ${resolved} (${binary}); refusing to fall back to PATH`,
    );
  }
  return { path, hostVersion, fetched: true };
}

/** Returns a PATH whose first entry provides `bun` and `bunx` at `version`. */
export function pathWithPinnedBun(
  version: string,
  scratch: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return resolvePinnedBun(version, scratch, env).path;
}

export type PinnedBunActivation = {
  version: string;
  path: string;
  hostVersion: string;
  fetched: boolean;
  cleanup: () => void;
};

/**
 * Resolve the repository's pinned Bun once and point `env.PATH` at it so every
 * child process inherits the pin. Prints one line naming the Bun version used.
 */
export function activatePinnedBun({
  label,
  repoRoot = process.cwd(),
  env = process.env,
}: {
  label: string;
  repoRoot?: string;
  env?: NodeJS.ProcessEnv;
}): PinnedBunActivation {
  const version = pinnedBunVersion(readFileSync(join(repoRoot, "package.json"), "utf8"));
  const scratch = mkdtempSync(join(tmpdir(), "poodle-pinned-bun-"));
  try {
    const resolved = resolvePinnedBun(version, scratch, env);
    env.PATH = resolved.path;
    const alreadyAnnounced = env.POODLE_PINNED_BUN_ACTIVE === version;
    if (!alreadyAnnounced) {
      console.log(
        resolved.fetched
          ? `${label}: using pinned Bun ${version} (fetched because active Bun is ${resolved.hostVersion})`
          : `${label}: using pinned Bun ${version}`,
      );
    }
    env.POODLE_PINNED_BUN_ACTIVE = version;
    return {
      version,
      path: resolved.path,
      hostVersion: resolved.hostVersion,
      fetched: resolved.fetched,
      cleanup: () => rmSync(scratch, { recursive: true, force: true }),
    };
  } catch (error) {
    rmSync(scratch, { recursive: true, force: true });
    throw error;
  }
}
