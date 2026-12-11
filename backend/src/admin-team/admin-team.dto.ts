import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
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

/** One-time invitation token (32 random bytes, base64url). */
export class InvitationTokenDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Invalid invitation link.' })
  token: string;
}

/** Same password rules as account setup (complete-setup.dto.ts). */
export class AcceptInvitationDto extends InvitationTokenDto {
  @IsNotEmpty()
  @IsString()
  @MinLength(10)
  @MaxLength(72)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message:
      'Password must include uppercase, lowercase, and numeric characters.',
  })
  password: string;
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
