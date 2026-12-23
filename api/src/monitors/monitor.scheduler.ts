import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { MonitorService } from './monitor.service';

@Injectable()
export class MonitorScheduler {
  private readonly logger = new Logger(MonitorScheduler.name);
  private running = false;
  constructor(private readonly monitors: MonitorService) {}

  @Interval('openstatus-monitor-scheduler', 10000)
  async scheduleDueChecks(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try { await this.monitors.runDueBatch(); }
    catch (error) { this.logger.error('Monitor batch failed.', error instanceof Error ? error.stack : String(error)); }
    finally { this.running = false; }
  }
}
