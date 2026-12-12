import { StartCollectionRunUseCase } from '../../application/start-collection-run.use-case.js';
import { GetCollectionRunUseCase } from '../../application/get-collection-run.use-case.js';
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { Roles } from '../../../auth/infrastructure/security/roles.decorator.js';
import { Role } from '../../../auth/domain/models/role.js';

@Roles(Role.CHECKER, Role.ADMIN)
@Controller('collection-runs')
export class CollectionRunsController {
  constructor(
    private readonly startCollectionRunUseCase: StartCollectionRunUseCase,
    private readonly getCollectionRunUseCase: GetCollectionRunUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async start(): Promise<{ id: string }> {
    const jobCollection =
      await this.startCollectionRunUseCase.execute('MANUAL');
    return {
      id: jobCollection.id,
    };
  }

  @Get(':collectionRunId')
  @HttpCode(HttpStatus.OK)
  findById(
    @Param('collectionRunId') collectionRunId: string,
  ): Promise<unknown> {
    return this.getCollectionRunUseCase.execute(collectionRunId);
  }
}
