# b4u.chat for Codex

Use the desktop plugin to read incoming WhatsApp chats, reply, manage contacts, create text templates for Meta approval, and launch approved-template broadcasts. Incoming messages reach the inbox through b4u.chat's Meta webhook. The plugin reads that inbox when asked.

Each API key is bound to one workspace. In b4u.chat **Settings → API keys**, create a dedicated key for the client workspace you intend to work in. Select only the needed scopes:

| Action | Permissions |
| --- | --- |
| Confirm workspace identity | No scopes |
| Read chats and incoming messages | `conversations:read`, `messages:read` |
| Send direct messages | `messages:send` |
| Find or update contacts | `contacts:read`, `contacts:write` |
| List or submit templates | `templates:read`, `templates:write` |
| Launch and track bulk sends | `broadcasts:send` |

On macOS, store the key as a password item named `b4u.chat Codex MCP` in Keychain Access. On other platforms, pass it to the desktop process as `B4U_WORKSPACE_API_KEY` using your local secret manager. Use a b4u.chat workspace API key here.

Build the plugin from the repository root with `sh plugins/b4u-chat/build.sh` using Node.js 20 or newer. Install **b4u.chat** from the **b4u.chat Workspace** source in Codex, then start a new chat. Run `whoami` whenever you change keys to verify the selected workspace.

Review the destination and content before every send, and use opted-in audiences for bulk campaigns. Inside the 24-hour customer-service window you can send free-form replies. Outside it, use a Meta-approved template. Template listing and creation require the b4u.chat deployment to include `/api/v1/templates`.
