import {
  IsBoolean,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Claiming the Super Admin role for the signed-in customer account. The new
 * password follows the same rules as every other staff account setup.
 */
export class ClaimSuperAdminDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  currentPassword: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(10)
  @MaxLength(72)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message:
      'Password must include uppercase, lowercase, and numeric characters.',
  })
  newPassword: string;

  // Must be true: the customer account becomes the Super Admin account.
  @IsBoolean()
  confirmAccountConversion: boolean;
}
