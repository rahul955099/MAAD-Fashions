import { registerDecorator, ValidationOptions } from 'class-validator';

import { isSafeCollectionLink } from '../../content-validation';

export function IsSafeCollectionLink(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (target, propertyKey) => {
    registerDecorator({
      name: 'isSafeCollectionLink',
      target: target.constructor,
      propertyName: propertyKey.toString(),
      options: validationOptions,
      validator: {
        validate: isSafeCollectionLink,
      },
    });
  };
}
