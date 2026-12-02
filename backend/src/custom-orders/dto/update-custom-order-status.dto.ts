import { IsEnum } from 'class-validator';
import { CustomOrderStatus } from '../../generated/prisma/enums';

export class UpdateCustomOrderStatusDto {
  @IsEnum(CustomOrderStatus)
  status: CustomOrderStatus;
}
