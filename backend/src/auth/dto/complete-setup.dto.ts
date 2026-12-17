import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CompleteSetupDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Invalid setup token.' })
  token: string;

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
