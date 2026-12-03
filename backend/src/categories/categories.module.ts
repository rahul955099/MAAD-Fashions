import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  CategoriesAdminController,
  CategoriesPublicController,
} from './categories.controller';
import { CategoriesService } from './categories.service';

@Module({
  imports: [AuthModule],
  controllers: [CategoriesAdminController, CategoriesPublicController],
  providers: [CategoriesService],
})
export class CategoriesModule {}
