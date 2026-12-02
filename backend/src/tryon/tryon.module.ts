import { Module } from '@nestjs/common';

import { TryOnController } from './tryon.controller';
import { TryOnService } from './tryon.service';
import { TryOnDisabledGuard } from './tryon-disabled.guard';

@Module({
  controllers: [TryOnController],
  providers: [TryOnService, TryOnDisabledGuard],
})
export class TryOnModule {}
