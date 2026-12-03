const DEVELOPMENT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
];

const DEPLOYED_ORIGINS = ['https://maad-fashions.netlify.app'];

type CorsEnvironment = {
  NODE_ENV?: string;
  FRONTEND_URL?: string;
};

export function getAllowedOrigins(
  env: CorsEnvironment = process.env,
): string[] {
  const origins = [
    ...(env.NODE_ENV === 'production' ? [] : DEVELOPMENT_ORIGINS),
    ...DEPLOYED_ORIGINS,
    env.FRONTEND_URL,
  ];

  return [
    ...new Set(
      origins
        .filter((origin): origin is string => Boolean(origin?.trim()))
        .map((origin) => origin.trim()),
    ),
  ];
}
