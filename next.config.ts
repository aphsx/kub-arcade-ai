import { execSync } from 'node:child_process'
import type { NextConfig } from 'next'

function readGitMeta(): { commitCount: string; gitSha: string } {
  try {
    const commitCount = execSync('git rev-list --count HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const gitSha = execSync('git rev-parse --short HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return { commitCount, gitSha }
  } catch {
    return {
      commitCount: '',
      gitSha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
    }
  }
}

const { commitCount, gitSha } = readGitMeta()

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_APP_BUILD_PATCH: commitCount,
    NEXT_PUBLIC_APP_GIT_SHA: gitSha,
  },
}

export default nextConfig
