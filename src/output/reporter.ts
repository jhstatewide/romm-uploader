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
    console.log(`discovered ${fileCount} files`);
  }

  /**
   * Report checksum computation
   */
  reportChecksum(filePath: string, algorithm: string): void {
    if (!this.options.verbose) return;
    console.log(`checksum ${algorithm} ${filePath}`);
  }

  /**
   * Report file result
   */
  reportFileResult(result: FileResult): void {
    if (this.options.json) return;

    console.log(`${result.status}\t${result.path}`);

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

    console.log('summary');
    console.log(`total_scanned=${summary.totalScanned}`);
    console.log(`already_existing=${summary.alreadyExisting}`);
    console.log(`uploaded=${summary.uploaded}`);
    console.log(`failed=${summary.failed}`);
    console.log(`elapsed_seconds=${(summary.elapsedMs / 1000).toFixed(2)}`);
  }

  /**
   * Report platforms list
   */
  reportPlatforms(platforms: Array<{ id: number; slug: string; name: string }>): void {
    if (this.options.json) {
      console.log(JSON.stringify({ platforms }, null, 2));
      return;
    }

    console.log('id\tslug\tname');
    platforms.forEach((p) => {
      console.log(`${p.id}\t${p.slug}\t${p.name}`);
    });
  }
}
