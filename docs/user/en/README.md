# MaskPilot User Documentation

## Plaintext Cookie interchange

Independent Cookie interchange uses plaintext JSON, Netscape or Set-Cookie text without a password. JSON preserves supported Cookie fields; lossy conversions are rejected. Host-only Set-Cookie requires its origin URL.

Choose a Profile and snapshot in the Cookie manager, then paste or copy transfer text. Save Changes saves the local snapshot; writing editor Cookies to the browser is a separate live action. Reading browser Cookies saves a snapshot rather than downloading a file. Search filters displayed rows, not the exported website scope.

Whole-Profile packages remain password-encrypted. Plaintext Cookie interchange does not disable private-data protection inside application persistence.

## Windows Desktop candidate

From a configured development checkout with dependencies installed and a verified MaskPilot-owned Chromium package, build a Windows x64 candidate with:

```powershell
npm run desktop:package-windows -- --chromium="<owned-package>/chrome.exe" --output="artifacts/packages/<new-candidate>"
```

The output directory must not already exist. Packaging checks the complete runtime inventory and runs the staged Chromium contract probe before publishing the directory. A failed build preserves existing output. Keep the entire output directory together, including `resources`; launch `MaskPilot.exe` from that directory. The candidate includes its JavaScript runtime and owned browser and does not require Node, npm or the development checkout on the target machine.

Workspace data is stored separately under the current user's application data directory. Profiles retain browser and download paths in their Runtime Settings; inspect those paths when moving an installation or reusing existing data. This command produces an unsigned local candidate, not a signed installer or an automatic update. Copying or extracting a package on another machine requires validation of that machine's Windows sandbox access and actual Profile startup.

## Guides

- [Chromium build and patch guide](chromium-build-and-patch-guide.md)

## Initial Cookies

In the Profile wizard, select **Import JSON** to save initial Cookies for that Profile's next browser launch. Saving does not start a browser. The batch stays pending across app restarts and failed launches; a successful import marks it applied. Clearing live Cookies and relaunching does not apply that batch again. To apply a replacement batch, stop the Profile, edit it, and save new initial JSON.

Existing Profile edits default to **Keep saved initialization**. Select **No initial import** explicitly to replace pending input with an empty batch; this does not clear existing browser data. Browser Storage shows whether initialization is pending or applied, with the Cookie count.

Invalid JSON or Cookie fields leave the editor open for correction and do not create the Profile or its quick Proxy. Changing wizard steps or Cookie mode retains typed input until you save or discard it. Cookie snapshots and live import/export remain separate operations.

## Profile resources and saving

Stop a Profile before changing its bound resources or initial Cookies. A running Profile still allows a name change. Select **No proxy** explicitly in the Proxy step to save a direct connection; a missing configured Proxy blocks launch. A Proxy that is bound to a Profile cannot be deleted until you select a different configuration for that Profile.

Saving disables the editor until the request settles. Closing it during a pending Save asks for confirmation and does not cancel that request. A later completion preserves any newer editor you opened. If the app reports that a write may have completed, refresh and inspect the saved state before retrying.

## Profile descriptions and startup

The wizard saves the group label, business platform, login username and notes with the Profile. These fields can be edited and cleared independently; they remain available after restarting the app. Platform here describes the account environment; fingerprint/device settings remain in the Fingerprint resource.

Set an absolute HTTP(S) startup URL to open it on launch. Empty input restores a blank page. Stop the Profile before changing this field through its wizard. Applicable initial Cookies are imported before the first configured request. A native network-error page keeps the browser running and records diagnostic failure. If control or diagnostic storage fails, the browser closes and initialization stays pending; imported browser data or requests may already have taken effect before a retry.

## Cookie transfer formats

Select Cookie JSON, Netscape jar or Set-Cookie. Set-Cookie host-only records require the original HTTP(S) origin URL; the URL path supplies the default Cookie path when Path is absent. Use one header per line. Supported Expires values use a GMT HTTP date. Netscape uses seven TAB-separated fields and zero expiry for session Cookies.

Format conversion validates the full draft and preserves the archive. Unsupported attributes or lossy conversions are rejected; Netscape cannot represent SameSite. Raw text stays in its selected format across navigation and Refresh. Save changes commits the archive; live Import applies the validated draft to the running browser and leaves archive changes unsaved. Save, Import or Revert raw edits before editing rows. After row edits, use Update transfer text to regenerate a non-JSON preview. Export uses the selected format and refuses unsupported conversion before creating an archive.

## Cookie archive names

Cookie archive **Save name** updates only the stored snapshot name. It retains unsaved Cookie rows and raw text; use **Save changes** to commit Cookie edits. Save a new draft before renaming its stored metadata. If a rename cannot be confirmed, refresh and inspect the archive before retrying.

## Closing the Desktop application

Closing the Desktop waits for accepted operations, stops the Profiles owned by that application instance and saves their terminal states before exiting. Reopen the application to start them again; bindings and browser data are retained. Browsers owned by another manager are left to that manager.

After a manager interruption, Refresh checks active records. On Windows, a Profile becomes startable again only after verified native evidence confirms its browser is absent; bindings and existing browser data are retained. A browser still owned by another manager cannot be controlled here. If ownership or process evidence is unavailable, actions remain disabled until the original manager closes the browser or the evidence can be checked. Recovery does not adopt processes or guarantee unflushed browser writes.

While closing, the window remains visible and interaction pauses. If closing cannot be confirmed, the window stays open with a failure message. Inspect the current states and retry. A request-drain timeout restores service access and does not schedule a delayed close after the old request eventually finishes. Unsaved editor drafts are not committed by Quit.

## Selected Profile operations

Start, stop or diagnose selected Profiles as a batch. Each Profile has its own result; a failure does not undo successful operations or prevent later eligible Profiles from being processed. Unavailable actions are skipped. The selection is captured when you click; duplicate commands and Profile Refresh stay disabled until results and the refreshed states settle. You can navigate or open a new draft while operations continue.

If a response is lost, the result is shown as uncertain. Refresh and inspect the current state before retrying. A failed refresh keeps the last-known rows and disables runtime actions until current states can be loaded. Successful reports from a partially failed Diagnose batch remain available in Diagnostics.

## Operation history

Profile lifecycle and Proxy operation metadata is saved by each acknowledged action, even if you never open Launch Logs or Audit. These views read the same durable facts after restart. Raw credentials, Cookies, URLs and runtime arguments are excluded. A failed refresh retains known rows with unavailable feedback; an empty history stays empty.

If intent evidence cannot be saved, Start/Stop does not begin. If the final evidence write fails after an operation took effect, the result is uncertain: refresh and check the actual Profile state before retrying. Restoring evidence access does not reconstruct missing past events. This history records operations, not fingerprint acceptance.

## Profile diagnostic summary

Each Profile shows the status and time of its latest saved diagnostic report, including after restart. Without a report it shows Unverified. Running and diagnostic success are separate facts: a browser error-page launch can remain running while its report fails. A failed report read shows unavailable feedback and retains the last known row until Refresh succeeds.

The summary describes the saved report and does not re-accept later configuration changes. Diagnose creates a new report. Known runtime states, including Starting, Stopping and Crashed, retain their own labels; valid actions still come from Profile Core.

If an auxiliary display read fails after a Profile command, the API returns unavailable feedback with the known Profile result and unavailable field names. A failed projection does not roll back a saved change or a completed Stop. Restore access and refresh before retrying; unavailable reports are not replaced with an Unverified summary.

Desktop shows a known completed Stop as completed and Stopped, alongside the unavailable-detail warning. A failed Start shows Failed. The last known diagnostic report stays separate from those runtime facts. Runtime actions remain disabled until a complete fresh read succeeds.

## Runtime Settings data

Settings updates reject invalid types, unsupported modes and unknown fields. API launch arguments are arrays of complete strings; a comma inside a feature argument stays inside that argument. Omitted fields retain their saved values; an empty optional locale, startup URL or executable path clears that value.

A supported historical invalid record can be inspected and explicitly repaired through the Settings API. It blocks launch until every invalid field is corrected. Repair retains the record identity, Profile ownership, creation time, unrelated settings and browser data. Unsupported versions or damaged metadata remain unavailable rather than being reset. If storage reports an uncertain write, refresh and inspect the saved result before retrying.

In Desktop Settings, select the record to edit. Use one complete launch argument per line. Save submits changed fields; both Save buttons use the same operation. Revert draft restores the latest known saved values locally. Switching records or views retains unsaved Settings input during the current app session. A pending Save disables that record's fields and duplicate saves, while another record remains editable. Closing the application does not commit unsaved drafts.

Supported invalid records show their actual mutable values as repair JSON with field issues. Correct every invalid field explicitly and Save; omitted fields retain their stored values. An empty optional string clears its value. Unsupported metadata is read-only. A failed or uncertain Save keeps your input. Refresh checks the store without discarding a dirty draft; use Revert draft afterward to inspect the latest saved values.

Live resource pages display actual records. A successful empty read stays empty; an unavailable refresh may retain previously read rows with an explicit warning. Such retained rows do not prove a current successful read.
