export function carCommand(text: string): string | null;
export function carRecommendations<T extends { id: string }>(items: T[], history: { id: string }[], currentId: string, limit?: number): T[];
