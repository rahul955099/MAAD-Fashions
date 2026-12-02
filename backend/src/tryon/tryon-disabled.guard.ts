import {
  CanActivate,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

@Injectable()
export class TryOnDisabledGuard implements CanActivate {
  canActivate(): boolean {
    throw new ServiceUnavailableException(
      'Virtual try-on is temporarily unavailable while secure image fetching and rate limiting are configured.',
    );
  }
}
