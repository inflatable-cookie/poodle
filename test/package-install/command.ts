export async function run(
  command: Array<string>,
  cwd: string,
  env?: Record<string, string>,
): Promise<void> {
  const child = Bun.spawn(command, {
    cwd,
    stdout: "inherit",
    stderr: "inherit",
    env: env ? { ...globalThis.process.env, ...env } : undefined,
  });
  const exitCode = await child.exited;
  if (exitCode !== 0) {
    throw new Error(`Command failed (${exitCode}): ${command.join(" ")}`);
  }
}

export async function runCapture(
  command: Array<string>,
  cwd: string,
  env?: Record<string, string>,
): Promise<string> {
  const { stdout, stderr, exitCode } = await runResult(command, cwd, env);
  if (exitCode !== 0) {
    throw new Error(`Command failed (${exitCode}): ${command.join(" ")}\n${stderr.trim()}`);
  }
  return stdout;
}

export async function runResult(
  command: Array<string>,
  cwd: string,
  env?: Record<string, string>,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const child = Bun.spawn(command, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: env ? { ...globalThis.process.env, ...env } : undefined,
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { exitCode, stdout, stderr };
}
