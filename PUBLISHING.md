# Publish Love Bomb to the VS Code Marketplace

These steps describe a first release using the official Marketplace website and a locally built VSIX. Publishing guidance was checked on December 10, 2026.

Project folder: `D:\priyanshu\dev-learning\love-bomb-vscode`

## 1. Create a Marketplace publisher

Open [Marketplace publisher management](https://marketplace.visualstudio.com/manage), sign in with your Microsoft account, and select **Create publisher**.

Suggested values:

| Field | Value |
| --- | --- |
| Publisher ID | `priyanshu-dev` |
| Publisher name | `Priyanshu Maithani` |

The publisher ID must be available and cannot be changed afterward. Your GitHub account does not automatically create a Marketplace publisher.

Reference: [Create a publisher](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#create-a-publisher).

## 2. Check the extension identity

In `package.json`, update these fields while keeping the rest of the file:

```json
"name": "love-bomb",
"displayName": "Love Bomb 💗",
"publisher": "priyanshu-dev",
"version": "0.2.0"
```

At the time this guide was written, `displayName` contained spaces and an emoji. Give it a readable Marketplace name.

Use the exact publisher ID you created. With the values above, the extension ID is `priyanshu-dev.love-bomb`. Version `0.2.0` is suitable for the first release.

If you choose a different publisher ID, also update the extension-ID and `vscode://` examples in `README.md` and this guide.

Reference: [Extension manifest](https://code.visualstudio.com/api/references/extension-manifest).

## 3. Prepare the listing content

The project already includes `README.md`, an MIT license, and a PNG icon.

Before uploading:

- Keep the Windows-only requirement clear.
- Add a screenshot or short GIF showing the hearts.
- Consider adding `CHANGELOG.md` describing version `0.2.0`.
- Check that the GitHub repository link points to the repository you intend to make available.

The README becomes the Marketplace description. Uploading the VSIX does not require pushing Git commits first; make the linked repository available when you are ready.

Reference: [Marketplace listing guidance](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#marketplace-integration).

## 4. Test and rebuild the release package

Run these commands in PowerShell. Continue only when each check passes:

```powershell
Set-Location 'D:\priyanshu\dev-learning\love-bomb-vscode'

npm ci
npm run check
npm test
npm run test:native
npm run package -- --target win32-x64
```

The existing packaging script supplies the Node 22 publishing tools through npm.

Output file:

```text
D:\priyanshu\dev-learning\love-bomb-vscode\love-bomb-0.2.0.vsix
```

Rebuild after changing the publisher, metadata, or source code so the uploaded archive contains the final changes.

Use `win32-x64` for this release because that is the Windows architecture tested during development. Platform-specific packaging prevents this build from being distributed as a universal extension. Test other architectures before adding packages for them.

Reference: [Platform-specific extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#platform-specific-extensions).

## 5. Install the exact VSIX locally

In a regular VS Code window:

1. Press **Ctrl+Shift+P**.
2. Select **Extensions: Install from VSIX…**.
3. Choose the newly rebuilt `love-bomb-0.2.0.vsix`.
4. Reload if prompted.

Check the hearts, Escape key, button customization, and configured triggers. This tests the packaged extension separately from the Extension Development Host.

Reference: [Install from a VSIX](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_install-from-a-vsix).

## 6. Upload to the official Marketplace

Return to [Marketplace publisher management](https://marketplace.visualstudio.com/manage):

1. Select your publisher.
2. Choose **New Extension → Visual Studio Code**.
3. Upload `love-bomb-0.2.0.vsix`.
4. Review the displayed details and submit.
5. Check the validation status and resolve any reported errors.

Manual VSIX upload is an officially supported publishing method.

Reference: [Publish an extension](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-an-extension).

## 7. Verify the public release

If you use publisher ID `priyanshu-dev`, the expected listing address after publishing is:

[Love Bomb Marketplace listing](https://marketplace.visualstudio.com/items?itemName=priyanshu-dev.love-bomb)

Once available, search the VS Code Extensions view for:

```text
@id:priyanshu-dev.love-bomb
```

Confirm that the name, description, version, README, icon, and Windows installation target match the intended release.

## 8. Publish future updates

1. Increase the version in `package.json`, for example from `0.2.0` to `0.2.1`, and keep `package-lock.json` in sync.
2. Update the package script's output filename: it currently hardcodes `love-bomb-0.2.0.vsix`.
3. Update the changelog if you added one.
4. Repeat the checks, packaging, and local installation with the new archive.
5. Use the existing Marketplace listing's update action to upload the new VSIX.

Keep the publisher ID and extension name the same so this remains an update to the existing extension.

## Optional: automate later releases

For future automated releases, use [GitHub Actions and Trusted Publishing/OIDC](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-with-github-actions-and-trusted-publishing).

Microsoft retired global Azure DevOps Personal Access Tokens on December 1, 2026, so older global-PAT publishing tutorials are outdated. The manual upload route above does not require configuring an automated publishing token.

Reference: [Retirement of global Personal Access Tokens](https://devblogs.microsoft.com/devops/retirement-of-global-personal-access-tokens-in-azure-devops/).
