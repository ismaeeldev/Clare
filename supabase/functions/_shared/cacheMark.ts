// Marks where the stable (cacheable) part of a system prompt ends. claude.ts splits the prompt here and puts
// cache_control on the first block; callers that append text after the prompt (suffix rules) land in the second block.
export const CACHE_BREAK = "\n<<<CLARE_CACHE_BREAK>>>\n";
