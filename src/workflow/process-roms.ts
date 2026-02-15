/**
 * Main workflow orchestration
 * Orchestrate scan -> hash -> exists? -> upload
 */

import { CliOptions, RunSummary } from '../types.js';
import { Reporter } from '../output/reporter.js';

export interface WorkflowOptions {
  config: CliOptions;
  reporter: Reporter;
}

/**
 * Process ROMs through the full workflow
 */
export async function processRoms(options: WorkflowOptions): Promise<RunSummary> {
  const { reporter } = options;

  console.log('[process-roms] Starting workflow...');

  // TODO: Phase 2-4 implementation
  // 1. Discover files
  // 2. Compute checksums (with cache)
  // 3. Check existence in ROMM
  // 4. Upload missing ROMs

  const summary: RunSummary = {
    totalScanned: 0,
    alreadyExisting: 0,
    uploaded: 0,
    failed: 0,
    elapsedMs: 0,
  };

  reporter.reportSummary(summary);
  return summary;
}
