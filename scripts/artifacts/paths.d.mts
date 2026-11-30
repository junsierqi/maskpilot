export type EngineeringArtifactCategory = "builds" | "packages" | "tests" | "evidence" | "scratch" | "archive";

export const repositoryRoot: string;
export const artifactRoot: string;
export const artifactCategories: readonly EngineeringArtifactCategory[];

export function resolveEngineeringOutput(value: string, options?: {
  readonly repository?: string;
  readonly category?: EngineeringArtifactCategory;
}): string;
export function artifactPath(category: EngineeringArtifactCategory, ...parts: string[]): string;
export function artifactDirectory(category: EngineeringArtifactCategory, ...parts: string[]): string;
export function createArtifactAttempt(category: EngineeringArtifactCategory, prefix: string): string;
export function engineeringTmpdir(): string;
export function engineeringEnvironment(environment?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
