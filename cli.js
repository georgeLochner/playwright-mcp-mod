#!/usr/bin/env node
/**
 * Copyright (c) Microsoft Corporation.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// Patch the MCP Server class to intercept tools/list responses for filtering
// This must happen BEFORE any Playwright MCP modules are loaded

const fs = require('fs');
const path = require('path');

// Parse --config argument to get tools config before the rest of the code runs
function parseToolsConfig() {
  const configArgIndex = process.argv.findIndex(arg => arg === '--config' || arg.startsWith('--config='));
  if (configArgIndex === -1) return null;

  let configPath;
  if (process.argv[configArgIndex].startsWith('--config=')) {
    configPath = process.argv[configArgIndex].split('=')[1];
  } else {
    configPath = process.argv[configArgIndex + 1];
  }

  if (!configPath) return null;

  // Resolve relative paths
  if (!path.isAbsolute(configPath)) {
    configPath = path.resolve(process.cwd(), configPath);
  }

  try {
    const configContent = fs.readFileSync(configPath, 'utf8');
    const config = JSON.parse(configContent);
    return config.tools || null;
  } catch (e) {
    return null;
  }
}

const toolsConfig = parseToolsConfig();

if (toolsConfig) {
  // Patch the Server prototype BEFORE any modules use it
  const mcpBundle = require('playwright/lib/mcp/sdk/bundle');
  const ServerClass = mcpBundle.Server;
  const originalSetRequestHandler = ServerClass.prototype.setRequestHandler;

  ServerClass.prototype.setRequestHandler = function(schema, handler) {
    if (schema === mcpBundle.ListToolsRequestSchema) {
      // Wrap the tools/list handler to filter tools
      const originalHandler = handler;
      const wrappedHandler = async (request, extra) => {
        const result = await originalHandler.call(this, request, extra);
        if (result?.tools) {
          if (toolsConfig.include) {
            const includeSet = new Set(toolsConfig.include);
            result.tools = result.tools.filter(t => includeSet.has(t.name));
          } else if (toolsConfig.exclude) {
            const excludeSet = new Set(toolsConfig.exclude);
            result.tools = result.tools.filter(t => !excludeSet.has(t.name));
          }
        }
        return result;
      };
      return originalSetRequestHandler.call(this, schema, wrappedHandler);
    }
    return originalSetRequestHandler.call(this, schema, handler);
  };
}

// NOW we can load the rest of the modules
const { program } = require('playwright-core/lib/utilsBundle');
const { decorateCommand } = require('playwright/lib/mcp/program');

const packageJSON = require('./package.json');
const p = program.version('Version ' + packageJSON.version).name('Playwright MCP');
decorateCommand(p, packageJSON.version)
void program.parseAsync(process.argv);
