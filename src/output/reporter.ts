/**
 * Output reporter module
 * Plain text and JSON output formatting
 */

import { FileResult, RunSummary } from '../types.js';

export interface ReporterOptions {
  json: boolean;
  verbose: boolean;
}

export class Reporter {
  private options: ReporterOptions;

  constructor(options: ReporterOptions) {
    this.options = options;
  }

  /**
   * Report file discovery results
   */
  reportDiscovery(fileCount: number): void {
    if (this.options.json) return;
    console.log(`📁 Discovered ${fileCount} files`);
  }

  /**
   * Report checksum computation
   */
  reportChecksum(filePath: string, algorithm: string): void {
    if (!this.options.verbose) return;
    console.log(`  🔐 ${algorithm}: ${filePath}`);
  }

  /**
   * Report file result
   */
  reportFileResult(result: FileResult): void {
    if (this.options.json) return;

    const icons: Record<string, string> = {
      uploaded: '✅',
      skipped_exists: '⏭️',
      failed: '❌',
      pending: '⏳',
    };

    const icon = icons[result.status] || '❓';
    console.log(`${icon} ${result.path}`);

    if (result.error) {
      console.log(`   Error: ${result.error}`);
    }
  }

  /**
   * Report final summary
   */
  reportSummary(summary: RunSummary): void {
    if (this.options.json) {
      console.log(JSON.stringify({ summary }, null, 2));
      return;
    }

    console.log('\n📊 Summary:');
    console.log(`  Total scanned: ${summary.totalScanned}`);
    console.log(`  Already existing: ${summary.alreadyExisting}`);
    console.log(`  Uploaded: ${summary.uploaded}`);
    console.log(`  Failed: ${summary.failed}`);
    console.log(`  Elapsed: ${(summary.elapsedMs / 1000).toFixed(2)}s`);
  }

  /**
   * Report platforms list
   */
  reportPlatforms(platforms: Array<{ id: number; slug: string; name: string }>): void {
    if (this.options.json) {
      console.log(JSON.stringify({ platforms }, null, 2));
      return;
    }

    console.log('\n📋 Available Platforms:');
    console.log('ID'.padEnd(6) + 'Slug'.padEnd(20) + 'Name');
    console.log('-'.repeat(50));
    platforms.forEach((p) => {
      console.log(`${String(p.id).padEnd(6)}${p.slug.padEnd(20)}${p.name}`);
    });
  }
}
