import { Transform } from 'class-transformer';
import {
  Equals,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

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

  // Optional: every invited member becomes ADMIN. The owner role can never
  // be invited; it only changes hands through an ownership transfer.
  @IsOptional()
  @IsIn(['ADMIN'])
  role?: string;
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

/** Phrase the owner must type to confirm an ownership transfer. */
export const TRANSFER_CONFIRMATION = 'TRANSFER OWNERSHIP';

export class TransferOwnershipDto {
  @IsInt()
  @Min(1)
  newOwnerId: number;

  // Re-authentication: the current owner's password, checked on the server.
  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  currentPassword: string;

  @Equals(TRANSFER_CONFIRMATION, {
    message: `Type ${TRANSFER_CONFIRMATION} to confirm the transfer.`,
  })
  confirmation: string;
}
