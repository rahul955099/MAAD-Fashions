import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';
import { CompleteSetupDto } from './complete-setup.dto';

export class SuperAdminSetupTokenDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Invalid setup token.' })
  token: string;
}

/** Same token and password rules as every other account setup. */
export class CompleteSuperAdminSetupDto extends CompleteSetupDto {
  // Required (true) when the e-mail already has a customer account: that
  // account becomes the Super Admin account. Never assumed.
  @IsOptional()
  @IsBoolean()
  confirmAccountConversion?: boolean;
}
