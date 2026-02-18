import { CliOptions } from '../types.js';

export function writeStdout(message: string): void {
  process.stdout.write(`${message}\n`);
}

export function writeStderr(message: string): void {
  process.stderr.write(`${message}\n`);
}

export function isHuman(config: CliOptions): boolean {
  return !config.json;
}

export function isVerbose(config: CliOptions): boolean {
  return config.verbose && !config.json;
}
