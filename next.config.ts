import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js'],
    };
    return config;
  },
  async redirects() {
    return [
      { source: '/setup', destination: '/battle/setup', permanent: false },
      { source: '/history', destination: '/battle/history', permanent: false },
      { source: '/history/:id', destination: '/battle/history/:id', permanent: false },
      { source: '/invite', destination: '/battle/invite', permanent: false },
      { source: '/invite/:id', destination: '/battle/invite/:id', permanent: false },
    ];
  },
};

export default nextConfig;
