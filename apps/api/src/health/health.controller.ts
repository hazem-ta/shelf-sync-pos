import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DatabaseService,
  type DbHealthStatus,
} from '../database/database.service';

export interface HealthResponse {
  status: 'ok';
  service: 'shelf-sync-pos-api';
  db: DbHealthStatus;
  timestamp: string;
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Check API and database health' })
  async getHealth(): Promise<HealthResponse> {
    const db = await this.databaseService.checkHealth();
    return {
      status: 'ok',
      service: 'shelf-sync-pos-api',
      db,
      timestamp: new Date().toISOString(),
    };
  }
}
