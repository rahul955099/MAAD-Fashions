import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service';

/**
 * Public, unauthenticated and safe to poll. Responses contain only up/down
 * states, uptime and a timestamp: never hosts, URLs or error messages.
 *
 *   GET /health/live   liveness: 200 while the process runs. Touches no
 *                      dependency, so a database or Redis outage never makes
 *                      the platform restart a healthy process. Use this as
 *                      the Render health check path.
 *   GET /health/ready  readiness: 200 only when the required dependencies
 *                      answer (PostgreSQL always; Redis in production),
 *                      otherwise 503. For monitors and deploy checks.
 *   GET /health        unchanged original endpoint, same as /health/ready.
 */
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  live() {
    return this.healthService.live();
  }

  @Get('ready')
  ready() {
    return this.readiness();
  }

  @Get()
  getHealth() {
    return this.readiness();
  }

  private async readiness() {
    const report = await this.healthService.check();

    if (report.status === 'error') {
      throw new ServiceUnavailableException(report);
    }

    return report;
  }
}
