let counter = 0;

/**
 * Generates a collision-resistant unique ID for queue items, messages, and reactions.
 */
export function generateUniqueId(prefix = 'id'): string {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}`;
}

