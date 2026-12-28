# Plugin Content Validator for RPG Maker MZ

![Version](https://img.shields.io/badge/version-1.1.0-blue.svg)
![RPG Maker MZ](https://img.shields.io/badge/RPG%20Maker-MZ-red.svg)
![License](https://img.shields.io/badge/license-CC%20BY%204.0-green.svg)

A validation tool that finds orphaned plugin commands, unrecognized notetags and other potential issues in your RPG Maker MZ project, so you can catch them before they cause problems at runtime.

## ✨ Features

- 🔍 **Plugin Command Detection**: finds commands that no enabled plugin has registered
- 🗺️ **Project-Wide Event Scan**: checks all maps, common events and troop events
- 🏷️ **Notetag Validation**: identifies unrecognized notetags in database entries
- ⚠️ **Syntax Checking**: detects nested or mismatched angle brackets
- 📜 **Script Analysis**: flags script calls that mention possibly missing plugins
- 🎯 **Suggestions**: offers close matches for mistyped commands and notetags
- 💾 **Export**: saves the report as a .txt file

## 📦 Installation

1. Download `PluginContentValidator.js`
2. Place it in your project's `js/plugins/` folder
3. Open the Plugin Manager in RPG Maker MZ
4. Add `PluginContentValidator` to your plugin list and enable it
5. Save your project

## 🎮 Usage

### Console

Save your project, start a test play, open the developer console (F8) and run:

```javascript
// Run a full validation scan
PluginValidator.runValidation()

// After "Validation Complete" appears, export the report
PluginValidator.exportReport()
```

### Plugin Commands

The same actions are available as event commands:

- **Run Full Validation**
- **Export Report**

The scan runs in the background, so an event does not wait for it to finish. If you call both from one event, add a **Wait** between them that is long enough for your project. An export requested during a scan is skipped with a console message.

## 📊 Reading the Report

The console shows the findings and a summary. The exported file also lists your active plugins and all registered commands.

### Orphaned Plugin Commands ❌

Commands in events that will not work because the plugin is disabled or removed, or does not register that command.

```
Location: Map: Town (ID: 4)
Event ID: 5
Command: RE;LIVE/MiniMapOverlay addMarker
Suggestion: No similar command found
```

**Fix:** correct the command, re-enable the plugin or remove the command.

### Unrecognized Notetags ℹ️

Tags that are not in the validator's known list. They may be typos, or valid tags that you have not added yet.

```
Location: Skills - Fireball (ID: 6)
Tag: <cooldwn: 3>
Suggestion: Did you mean: <cooldown>?
```

### Malformed Notetags ⚠️

Entries with nested brackets such as `<<cooldown:5>>`, or with different numbers of `<` and `>`, such as `<cooldown:5`.

```
Location: Skills - Ice Blast (ID: 15)
Issue: Mismatched brackets: 3 opening, 2 closing
```

### Potential Script Call Issues ⚠️

Script calls of the form `Name.method(...)` where `Name` contains `Plugin` or `Game`, and is neither an enabled plugin nor an existing global object.

```
Location: Map: Battle Arena (ID: 8)
Issue: Reference to possibly non-existent plugin: CustomBattlePlugin
```

Exported files are named `Plugin_Validation_Report_YYYY-MM-DD.txt`.

## 🏷️ Adding Your Own Notetags

Add your tags to the `KNOWN_TAGS` list near the top of `PluginContentValidator.js`. Matching ignores case.

```javascript
const KNOWN_TAGS = new Set([
    // ...existing tags...
    'element', 'classstyle'
].map(tag => tag.toLowerCase()));
```

The default list is tailored to the RE;LIVE project's plugins, so expect to edit it for other projects.

## 🔧 How It Works

1. **Plugin registry:** reads the enabled plugins and the commands they registered with `PluginManager.registerCommand`
2. **Event scan:** loads every map file and checks map, common and troop events
3. **Database scan:** checks notetags on actors, classes, skills, items, weapons, armors, enemies and states
4. **Report:** prints the findings and suggestions to the console

Commands are matched by plugin file name and command name, so a plugin in a subfolder such as `RE;LIVE/PluginName` is matched as `PluginName`. The validator only runs when you call it.

## 🐛 Troubleshooting

**"Database not loaded"**: run the validation after the title screen has loaded.

**"Could not load map"**: check that the map's file exists in `data/` and is valid JSON, then save the project again.

**A command that works is reported as orphaned**: check that the plugin is enabled and registers the command under its own file name.

**Recent map changes are missing**: maps are read from disk, so save the project and run the scan again.

**A formula is reported as mismatched brackets**: a `<` or `>` used as a comparison inside a note counts as a bracket.

**The export does not download**: try it from test play, and check your download settings if running in a browser.

## 💡 Suggested Workflow

Run a validation after adding or removing plugins, after database changes and before releases. Fix issues in this order:

1. Orphaned plugin commands
2. Malformed notetags
3. Script call issues
4. Unrecognized notetags

## 📝 Limitations

- Map notes, event notes, tileset notes and movement route scripts are not checked.
- Notetags are only compared with the known list; the validator cannot tell whether a plugin really uses them.
- Script calls are checked by name pattern, so some problems will be missed.
- Issues that only appear at runtime, such as dynamically built commands, are not detected.

## 🗒️ Changelog

### 1.1.0
- Fixed: all maps are now scanned, not just the current one
- Added: common event and troop event scanning
- Added: notetag typo suggestions
- Fixed: results no longer accumulate between runs
- Fixed: command matching, multi-line script calls, block notetag closing tags and exported arguments
- Removed: unused code

### 1.0.0
- Initial release

## 📄 License

This project is licensed under the **Creative Commons Attribution 4.0 International License**.

You are free to:
* ✅ **Share**: copy and redistribute in any medium or format
* ✅ **Adapt**: remix, transform and build upon the material
* ✅ **Commercial Use**: use for commercial projects

Under the following terms:
* 📝 **Attribution**: you must give appropriate credit, provide a link to the license and indicate if changes were made.

[View Full License](https://creativecommons.org/licenses/by/4.0/)

## 👏 Credits

* **Author**: Alexandros Panagiotakopoulos
* **Framework**: RPG Maker MZ Plugin System

## 🤝 Contributing

Found a bug or have a suggestion? Open an issue or submit a pull request on GitHub.

---

**Made with ❤️ for the RPG Maker community**
