import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  ASSIGNABLE_TEAM_ROLES,
  GRANTABLE_PERMISSIONS,
} from '../auth/permissions';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class InviteTeamMemberDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;

  // SUPER_ADMIN is deliberately not assignable.
  @IsIn(ASSIGNABLE_TEAM_ROLES)
  role: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsIn(GRANTABLE_PERMISSIONS, { each: true })
  permissions?: string[];
}

export class UpdateTeamMemberDto {
  @IsOptional()
  @IsIn(ASSIGNABLE_TEAM_ROLES)
  role?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsIn(GRANTABLE_PERMISSIONS, { each: true })
  permissions?: string[];
}
