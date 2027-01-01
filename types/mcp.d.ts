// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

/** Type-only entry point for DSH host plugins. */
export type McpValue = string | number | boolean
export interface McpTool {
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<
      string,
      {
        type: 'string' | 'number' | 'integer' | 'boolean'
        description?: string
        enum?: readonly McpValue[]
      }
    >
    required?: readonly string[]
    additionalProperties?: false
  }
}
export type McpHandler = (
  args: Readonly<Record<string, McpValue | undefined>>,
  context: { readonly signal: AbortSignal },
) => string | Promise<string>

export interface XiaozhiMcp {
  /** Return the disposer from ctx.effect to unregister this tool on plugin unload. */
  registerTool(tool: McpTool, handler: McpHandler): () => void
}
