//=============================================================================
// Plugin Content Validator
// Version: 1.1.0
//=============================================================================

/*:
 * @target MZ
 * @plugindesc Detects orphaned plugin commands, notetags, and mismatches in your project
 * @author Alexandros Panagiotakopoulos
 * @url https://alexandrospanag.github.io
 * @date 15/11/2025
 *
 * @help
 * ============================================================================
 * Plugin Content Validator
 * ============================================================================
 * 
 * This plugin scans your entire project for:
 * - Plugin commands from disabled/removed plugins
 * - Unrecognized notetags in database entries
 * - Malformed notetag syntax
 * - Script calls to non-existent plugin functions
 * - Potential typos in plugin commands and notetags
 *
 * Maps, common events and troop events are scanned. Map files are read from
 * disk, so save your project before running.
 *
 * Usage:
 * Open the console (F8) and type: PluginValidator.runValidation()
 * 
 * The report will be displayed in the console and can be exported.
 *
 * ============================================================================
 * 
 * @command runValidation
 * @text Run Full Validation
 * @desc Scans the entire project for orphaned content and mismatches
 *
 * @command exportReport
 * @text Export Report
 * @desc Exports the last validation report to a text file
 * 
 * ============================================================================
 * Terms of Use
 * ============================================================================
 *   - Free for commercial and non-commercial use with proper attribution
 *   - Modify as needed for your project
 *   - Include copyright notice when redistributing
 *   - See LICENSE.md for full terms
 *
 */

(() => {
    'use strict';

    const pluginName = "PluginContentValidator";

    //=========================================================================
    // Known notetags (add your own here)
    //=========================================================================

    const KNOWN_TAGS = new Set([
        // ---------------------------------------------------------------
        // General / RPG Maker MZ built-in
        // ---------------------------------------------------------------
        'note', 'meta', 'description',

        // ---------------------------------------------------------------
        // UnifiedTacticalSystem (RE;LIVE/UnifiedTacticalSystem)
        // ---------------------------------------------------------------
        // Cooldown system
        'cooldown', 'cooldownreduce',
        // Quick skills
        'quickskill', 'quickcost',
        // Resource costs / requirements
        'hpcost', 'hpcostflat', 'requirehp', 'requiretp',
        // Limit break / uses
        'limitbreak', 'usesperbattle',
        // Finisher
        'finisher', 'finisherthreshold', 'statedamagebonus',
        // Momentum
        'buildmomentum', 'requiremomentum', 'consumemomentum',
        // Stance
        'stance', 'stanceskill', 'requirestance',
        // Targeting & positioning
        'pierce', 'piercepercent', 'backstab', 'aoe',
        // Passive skills
        'passive', 'passivestate', 'onattackstate', 'onattackselfstate',
        'onhitstate', 'hpregen', 'mpregen', 'tpregen',
        // Multi-hit & execution
        'multihit', 'randomhits', 'execute',
        // Charge skills
        'chargeskill',
        // State tags
        'stackmax', 'momentum',
        // Slip damage / heal (HP)
        'slipdamage', 'slipheal', 'slipdamagepercent', 'sliphealPercent',
        'slipformula',
        // Slip damage / heal (MP)
        'slipmpdamage', 'slipmpheal', 'slipmpdamagepercent', 'slipmphealPercent',
        'slipmpformula',
        // Slip damage / heal (TP)
        'sliptpdamage', 'sliptpgain', 'sliptpdamagepercent', 'sliptpgainpercent',
        'sliptpformula',
        // Slip chance
        'slipchance',
        // Misc skill tags used in your database
        'hide',

        // ---------------------------------------------------------------
        // SkillSystemPlugin / extra skill tags used in database
        // (removeByAction, criticalGuaranteed, reviveParty, chargeTime, stunChance)
        // ---------------------------------------------------------------
        'removebyaction', 'criticalguaranteed', 'reviveparty',
        'chargetime', 'stunchance',

        // ---------------------------------------------------------------
        // CustomEquipMenu (RE;LIVE/CustomEquipMenu)
        // ---------------------------------------------------------------
        'equip',

        // ---------------------------------------------------------------
        // Enemy_SideView_Sprites (RE;LIVE/Enemy_SideView_Sprites)
        // ---------------------------------------------------------------
        'sideviewsprite',

        // ---------------------------------------------------------------
        // EventRespawnTimer (RE;LIVE/EventRespawnTimer)
        // ---------------------------------------------------------------
        'respawn',

        // ---------------------------------------------------------------
        // SkillCastToMove (RE;LIVE/SkillCastToMove)
        // ---------------------------------------------------------------
        'casttomove', 'castmove',

        // ---------------------------------------------------------------
        // HeightModifier / TN_SpriteExtender
        // ---------------------------------------------------------------
        'height', 'spriteheight', 'torsoratio',

        // ---------------------------------------------------------------
        // DoubleSizer / TripleSizer (RE;LIVE)
        // ---------------------------------------------------------------
        'doublesizer', 'triplesizer', 'nosizer',

        // ---------------------------------------------------------------
        // LightingSystem (RE;LIVE/LightingSystem)
        // ---------------------------------------------------------------
        'light', 'lightradius', 'lightcolor', 'lightintensity',
        'nolight', 'lamp',

        // ---------------------------------------------------------------
        // PartyJump (RE;LIVE/PartyJump)
        // ---------------------------------------------------------------
        'nojump', 'jumpheight',

        // ---------------------------------------------------------------
        // RandomLootPlugin (RE;LIVE/RandomLootPlugin)
        // ---------------------------------------------------------------
        'loot', 'lootchance', 'loottable',

        // ---------------------------------------------------------------
        // MiniMapOverlay (RE;LIVE/MiniMapOverlay)
        // ---------------------------------------------------------------
        'minimap', 'minimapicon', 'nominimap',

        // ---------------------------------------------------------------
        // TimeSystem (RE;LIVE/TimeSystem)
        // ---------------------------------------------------------------
        'timetrigger', 'openhours', 'closedhours',

        // ---------------------------------------------------------------
        // WeatherSystem (RE;LIVE/WeatherSystem)
        // ---------------------------------------------------------------
        'weather', 'noweather',

        // ---------------------------------------------------------------
        // Sun_0_SvEquipSpriteEx
        // ---------------------------------------------------------------
        'equipimg', 'equipcustimg1', 'equipcustimg2',
        'equipsvimg1', 'equipsvimg2',
        'armorimageitem', 'weaponimageitem',
        'custarmortypemodeitem', 'custequipmotionmodeitem',
        'custweapontypemodeitem', 'equipspriteconfigitem',
        'equipspriteenableitem'
    ].map(tag => tag.toLowerCase()));

    //=========================================================================
    // Plugin Validator Core
    //=========================================================================
    
    class PluginValidator {
        constructor() {
            this.isRunning = false;
            this.reset();
        }

        reset() {
            this.report = {
                timestamp: null,
                orphanedCommands: [],
                orphanedNotetags: [],
                malformedNotetags: [],
                scriptCallIssues: []
            };
            this.activePlugins = new Map();
            this.registeredCommands = new Set();
        }

        //---------------------------------------------------------------------
        // Main Validation Entry Point
        //---------------------------------------------------------------------
        async runValidation() {
            if (this.isRunning) {
                console.log('Validation is already running.');
                return;
            }
            console.log('%c=== Plugin Content Validator ===', 'color: #4CAF50; font-size: 16px; font-weight: bold;');
            console.log('Starting validation scan...\n');
            
            // Check if game is properly initialized
            if (typeof $plugins === 'undefined') {
                console.log('%c❌ ERROR: $plugins is not defined!', 'color: #f44336; font-weight: bold;');
                console.log('The game may not be fully loaded. Try running this after the title screen or during gameplay.');
                return;
            }
            
            if (!$dataActors || !$dataClasses || !$dataSkills || !$dataMapInfos) {
                console.log('%c❌ ERROR: Database not loaded!', 'color: #f44336; font-weight: bold;');
                console.log('Please run validation during gameplay or after the game has fully loaded.');
                return;
            }
            
            console.log(`Found ${$plugins.length} total plugins in list`);
            const activeCount = $plugins.filter(p => p && p.status).length;
            console.log(`Found ${activeCount} active plugins\n`);
            
            this.isRunning = true;
            try {
                this.reset();
                this.report.timestamp = new Date().toISOString();

                // Phase 1: Build registry of active plugins
                this.buildPluginRegistry();

                // Phase 2: Scan maps, common events and troop events
                await this.scanAllEvents();

                // Phase 3: Scan database for notetags
                this.scanDatabase();

                // Phase 4: Generate and display report
                this.generateReport();

                console.log('\n%c=== Validation Complete ===', 'color: #4CAF50; font-size: 16px; font-weight: bold;');
            } finally {
                this.isRunning = false;
            }
        }

        //---------------------------------------------------------------------
        // Phase 1: Build Plugin Registry
        //---------------------------------------------------------------------
        buildPluginRegistry() {
            console.log('%cPhase 1: Building plugin registry...', 'color: #2196F3; font-weight: bold;');
            
            $plugins
                .filter(plugin => plugin && plugin.status)
                .forEach(plugin => this.activePlugins.set(Utils.extractFileName(plugin.name), plugin));

            // MZ stores commands in a plain object keyed "PluginName:commandName"
            Object.keys(PluginManager._commands).forEach(key => this.registeredCommands.add(key));

            console.log(`Found ${this.activePlugins.size} active plugins`);
            console.log(`Registered commands: ${this.registeredCommands.size}`);
        }

        //---------------------------------------------------------------------
        // Phase 2: Scan Events
        //---------------------------------------------------------------------
        async scanAllEvents() {
            console.log('%cPhase 2: Scanning events...', 'color: #2196F3; font-weight: bold;');

            for (const mapInfo of $dataMapInfos) {
                if (!mapInfo) continue;

                const mapData = await this.loadMapData(mapInfo.id);
                if (!mapData) {
                    console.warn(`Could not load map ${mapInfo.id} (${mapInfo.name}); skipped.`);
                    continue;
                }

                const location = `Map: ${mapInfo.name} (ID: ${mapInfo.id})`;
                mapData.events.forEach(event => {
                    if (!event) return;
                    event.pages.forEach((page, pageIndex) => {
                        this.scanCommandList(page.list, location, event.id, pageIndex);
                    });
                });
            }

            $dataCommonEvents.forEach(event => {
                if (!event) return;
                this.scanCommandList(event.list, `Common Event: ${event.name}`, event.id, 0);
            });

            $dataTroops.forEach(troop => {
                if (!troop) return;
                troop.pages.forEach((page, pageIndex) => {
                    this.scanCommandList(page.list, `Troop: ${troop.name}`, troop.id, pageIndex);
                });
            });
        }

        loadMapData(mapId) {
            return new Promise(resolve => {
                const xhr = new XMLHttpRequest();
                xhr.open('GET', 'data/Map%1.json'.format(mapId.padZero(3)));
                xhr.overrideMimeType('application/json');
                xhr.onload = () => {
                    try {
                        resolve(xhr.status < 400 ? JSON.parse(xhr.responseText) : null);
                    } catch (e) {
                        resolve(null);
                    }
                };
                xhr.onerror = () => resolve(null);
                xhr.send();
            });
        }

        scanCommandList(list, location, eventId, pageIndex) {
            list.forEach((command, commandIndex) => {
                const position = { location, eventId, pageIndex, commandIndex };

                // Plugin command: [pluginName, commandName, label, args]
                if (command.code === 357) {
                    const [fullPluginName, commandName, , args] = command.parameters;
                    const key = `${Utils.extractFileName(fullPluginName)}:${commandName}`;

                    if (!this.registeredCommands.has(key)) {
                        this.report.orphanedCommands.push({
                            ...position,
                            command: `${fullPluginName} ${commandName}`,
                            args: args,
                            suggestion: this.findSimilarCommand(key)
                        });
                    }
                }

                // Script call: first line is 355, continuation lines are 655
                if (command.code === 355) {
                    const lines = [command.parameters[0]];
                    for (let i = commandIndex + 1; list[i] && list[i].code === 655; i++) {
                        lines.push(list[i].parameters[0]);
                    }
                    this.scanScriptCall(lines.join('\n'), position);
                }
            });
        }

        scanScriptCall(script, position) {
            const pluginCallPattern = /(\w+)\.\w+\(/g;
            let match;

            while ((match = pluginCallPattern.exec(script)) !== null) {
                const namespace = match[1];

                // Active plugins and existing globals (e.g. PluginManager) are fine
                if (this.activePlugins.has(namespace) || namespace in window) continue;

                if (namespace.includes('Plugin') || namespace.includes('Game')) {
                    this.report.scriptCallIssues.push({
                        ...position,
                        script: script.substring(0, 100),
                        possibleIssue: `Reference to possibly non-existent plugin: ${namespace}`
                    });
                }
            }
        }

        //---------------------------------------------------------------------
        // Phase 3: Scan Database
        //---------------------------------------------------------------------
        scanDatabase() {
            console.log('%cPhase 3: Scanning database for notetags...', 'color: #2196F3; font-weight: bold;');
            
            const databases = [
                { name: 'Actors', data: $dataActors },
                { name: 'Classes', data: $dataClasses },
                { name: 'Skills', data: $dataSkills },
                { name: 'Items', data: $dataItems },
                { name: 'Weapons', data: $dataWeapons },
                { name: 'Armors', data: $dataArmors },
                { name: 'Enemies', data: $dataEnemies },
                { name: 'States', data: $dataStates }
            ];
            
            databases.forEach(db => {
                if (!db.data) return;
                
                db.data.forEach((entry, index) => {
                    if (!entry || !entry.note) return;
                    
                    this.scanNotetags(entry.note, db.name, index, entry.name);
                });
            });
        }

        scanNotetags(notetext, dbType, entryId, entryName) {
            // Pattern to match notetags: <tagname> or <tagname: value>
            const notetagPattern = /<([^>:]+)(?::([^>]+))?>/g;
            let match;
            
            while ((match = notetagPattern.exec(notetext)) !== null) {
                const tagName = match[1].trim();
                const tagValue = match[2] ? match[2].trim() : null;
                
                // Closing half of a block notetag, e.g. </tag>
                if (tagName.startsWith('/')) continue;

                // Check for malformed tags
                if (tagName.includes('<') || tagName.includes('>')) {
                    this.report.malformedNotetags.push({
                        location: `${dbType} - ${entryName} (ID: ${entryId})`,
                        tag: match[0],
                        issue: 'Nested or malformed brackets'
                    });
                }
                
                // Check if this notetag is recognized
                // This is a simplified check - in reality, we'd need plugin metadata
                if (!this.isRecognizedNotetag(tagName)) {
                    this.report.orphanedNotetags.push({
                        location: `${dbType} - ${entryName} (ID: ${entryId})`,
                        tag: tagName,
                        fullTag: match[0],
                        suggestion: this.findSimilarNotetag(tagName)
                    });
                }
            }
            
            // Check for unclosed tags
            const openBrackets = (notetext.match(/</g) || []).length;
            const closeBrackets = (notetext.match(/>/g) || []).length;
            
            if (openBrackets !== closeBrackets) {
                this.report.malformedNotetags.push({
                    location: `${dbType} - ${entryName} (ID: ${entryId})`,
                    issue: `Mismatched brackets: ${openBrackets} opening, ${closeBrackets} closing`
                });
            }
        }

        isRecognizedNotetag(tagName) {
            return KNOWN_TAGS.has(tagName.toLowerCase());
        }

        //---------------------------------------------------------------------
        // Typo Detection & Suggestions
        //---------------------------------------------------------------------
        findSimilarCommand(command) {
            const match = this.findClosest(command, this.registeredCommands);
            return match ? `Did you mean: ${match}?` : 'No similar command found';
        }

        findSimilarNotetag(tag) {
            const match = this.findClosest(tag, KNOWN_TAGS);
            return match ? `Did you mean: <${match}>?` : 'Check plugin documentation for valid notetags';
        }

        findClosest(text, candidates) {
            let bestMatch = null;
            let bestScore = 0.6;

            for (const candidate of candidates) {
                const score = this.calculateSimilarity(text, candidate);
                if (score > bestScore) {
                    bestScore = score;
                    bestMatch = candidate;
                }
            }

            return bestMatch;
        }

        calculateSimilarity(str1, str2) {
            // Levenshtein distance-based similarity
            const longer = str1.length > str2.length ? str1 : str2;
            const shorter = str1.length > str2.length ? str2 : str1;
            
            if (longer.length === 0) return 1.0;
            
            const distance = this.levenshteinDistance(longer.toLowerCase(), shorter.toLowerCase());
            return (longer.length - distance) / longer.length;
        }

        levenshteinDistance(str1, str2) {
            const matrix = [];
            
            for (let i = 0; i <= str2.length; i++) {
                matrix[i] = [i];
            }
            
            for (let j = 0; j <= str1.length; j++) {
                matrix[0][j] = j;
            }
            
            for (let i = 1; i <= str2.length; i++) {
                for (let j = 1; j <= str1.length; j++) {
                    if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
                        matrix[i][j] = matrix[i - 1][j - 1];
                    } else {
                        matrix[i][j] = Math.min(
                            matrix[i - 1][j - 1] + 1,
                            matrix[i][j - 1] + 1,
                            matrix[i - 1][j] + 1
                        );
                    }
                }
            }
            
            return matrix[str2.length][str1.length];
        }

        //---------------------------------------------------------------------
        // Report Generation
        //---------------------------------------------------------------------
        countIssues() {
            return this.report.orphanedCommands.length +
                this.report.orphanedNotetags.length +
                this.report.malformedNotetags.length +
                this.report.scriptCallIssues.length;
        }

        generateReport() {
            console.log('\n%c========== VALIDATION REPORT ==========', 'color: #FF9800; font-size: 14px; font-weight: bold;');
            console.log(`Generated: ${this.report.timestamp}\n`);
            
            // Orphaned Plugin Commands
            if (this.report.orphanedCommands.length > 0) {
                console.log('%c❌ Orphaned Plugin Commands:', 'color: #f44336; font-weight: bold;');
                this.report.orphanedCommands.forEach((issue, idx) => {
                    console.log(`${idx + 1}. ${issue.location}`);
                    console.log(`   Event ID: ${issue.eventId}, Page: ${issue.pageIndex}`);
                    console.log(`   Command: ${issue.command}`);
                    console.log(`   ${issue.suggestion}`);
                    console.log('');
                });
            } else {
                console.log('%c✓ No orphaned plugin commands found', 'color: #4CAF50;');
            }
            
            // Orphaned Notetags
            if (this.report.orphanedNotetags.length > 0) {
                console.log('%c❌ Unrecognized Notetags:', 'color: #f44336; font-weight: bold;');
                this.report.orphanedNotetags.forEach((issue, idx) => {
                    console.log(`${idx + 1}. ${issue.location}`);
                    console.log(`   Tag: ${issue.fullTag}`);
                    console.log(`   ${issue.suggestion}`);
                    console.log('');
                });
            } else {
                console.log('%c✓ No unrecognized notetags found', 'color: #4CAF50;');
            }
            
            // Malformed Notetags
            if (this.report.malformedNotetags.length > 0) {
                console.log('%c❌ Malformed Notetags:', 'color: #f44336; font-weight: bold;');
                this.report.malformedNotetags.forEach((issue, idx) => {
                    console.log(`${idx + 1}. ${issue.location}`);
                    console.log(`   Issue: ${issue.issue}`);
                    if (issue.tag) console.log(`   Tag: ${issue.tag}`);
                    console.log('');
                });
            } else {
                console.log('%c✓ No malformed notetags found', 'color: #4CAF50;');
            }
            
            // Script Call Issues
            if (this.report.scriptCallIssues.length > 0) {
                console.log('%c⚠️  Potential Script Call Issues:', 'color: #FF9800; font-weight: bold;');
                this.report.scriptCallIssues.forEach((issue, idx) => {
                    console.log(`${idx + 1}. ${issue.location}`);
                    console.log(`   Event ID: ${issue.eventId}, Page: ${issue.pageIndex}`);
                    console.log(`   Issue: ${issue.possibleIssue}`);
                    console.log(`   Script: ${issue.script}...`);
                    console.log('');
                });
            } else {
                console.log('%c✓ No script call issues detected', 'color: #4CAF50;');
            }
            
            // Summary
            const totalIssues = this.countIssues();
            
            console.log('\n%c========== SUMMARY ==========', 'color: #FF9800; font-size: 14px; font-weight: bold;');
            console.log(`Total Issues Found: ${totalIssues}`);
            console.log(`- Orphaned Commands: ${this.report.orphanedCommands.length}`);
            console.log(`- Unrecognized Notetags: ${this.report.orphanedNotetags.length}`);
            console.log(`- Malformed Notetags: ${this.report.malformedNotetags.length}`);
            console.log(`- Script Call Issues: ${this.report.scriptCallIssues.length}`);
            
            console.log('\nTo export this report, run: PluginValidator.exportReport()');
        }

        //---------------------------------------------------------------------
        // Export Report
        //---------------------------------------------------------------------
        exportReport() {
            if (this.isRunning || !this.report.timestamp) {
                console.log('No finished report yet. Run PluginValidator.runValidation() first.');
                return;
            }

            let output = "=".repeat(80) + "\n";
            output += "RPG MAKER MZ - PLUGIN CONTENT VALIDATION REPORT\n";
            output += "Generated: " + new Date().toLocaleString() + "\n";
            output += "=".repeat(80) + "\n\n";
            
            // Summary Section
            const totalIssues = this.countIssues();
            
            output += "SUMMARY\n";
            output += "-".repeat(80) + "\n";
            output += `Total Issues Found: ${totalIssues}\n`;
            output += `  - Orphaned Plugin Commands: ${this.report.orphanedCommands.length}\n`;
            output += `  - Unrecognized Notetags: ${this.report.orphanedNotetags.length}\n`;
            output += `  - Malformed Notetags: ${this.report.malformedNotetags.length}\n`;
            output += `  - Script Call Issues: ${this.report.scriptCallIssues.length}\n`;
            output += "\n\n";
            
            // Active Plugins Section
            output += "ACTIVE PLUGINS\n";
            output += "-".repeat(80) + "\n";
            if (this.activePlugins.size > 0) {
                let pluginNum = 1;
                for (let [name, plugin] of this.activePlugins) {
                    output += `${pluginNum}. ${name}\n`;
                    if (plugin.description) {
                        output += `   Description: ${plugin.description}\n`;
                    }
                    pluginNum++;
                }
            } else {
                output += "No active plugins detected.\n";
            }
            output += "\n\n";
            
            // Registered Commands Section
            output += "REGISTERED PLUGIN COMMANDS\n";
            output += "-".repeat(80) + "\n";
            if (this.registeredCommands.size > 0) {
                const commands = Array.from(this.registeredCommands).sort();
                commands.forEach((cmd, idx) => {
                    output += `${idx + 1}. ${cmd}\n`;
                });
            } else {
                output += "No plugin commands registered.\n";
            }
            output += "\n\n";
            
            // Orphaned Plugin Commands
            output += "=".repeat(80) + "\n";
            output += "ORPHANED PLUGIN COMMANDS\n";
            output += "=".repeat(80) + "\n";
            if (this.report.orphanedCommands.length > 0) {
                this.report.orphanedCommands.forEach((issue, idx) => {
                    output += `\n${idx + 1}. ${issue.command}\n`;
                    output += "-".repeat(80) + "\n";
                    output += `Location: ${issue.location}\n`;
                    output += `Event ID: ${issue.eventId}\n`;
                    output += `Page Index: ${issue.pageIndex}\n`;
                    output += `Command Index: ${issue.commandIndex}\n`;
                    if (issue.args && Object.keys(issue.args).length > 0) {
                        output += `Arguments: ${JSON.stringify(issue.args)}\n`;
                    }
                    output += `Suggestion: ${issue.suggestion}\n`;
                });
            } else {
                output += "\nNo orphaned plugin commands found. ✓\n";
            }
            output += "\n\n";
            
            // Unrecognized Notetags
            output += "=".repeat(80) + "\n";
            output += "UNRECOGNIZED NOTETAGS\n";
            output += "=".repeat(80) + "\n";
            if (this.report.orphanedNotetags.length > 0) {
                this.report.orphanedNotetags.forEach((issue, idx) => {
                    output += `\n${idx + 1}. ${issue.fullTag}\n`;
                    output += "-".repeat(80) + "\n";
                    output += `Location: ${issue.location}\n`;
                    output += `Tag Name: ${issue.tag}\n`;
                    output += `Suggestion: ${issue.suggestion}\n`;
                });
            } else {
                output += "\nNo unrecognized notetags found. ✓\n";
            }
            output += "\n\n";
            
            // Malformed Notetags
            output += "=".repeat(80) + "\n";
            output += "MALFORMED NOTETAGS\n";
            output += "=".repeat(80) + "\n";
            if (this.report.malformedNotetags.length > 0) {
                this.report.malformedNotetags.forEach((issue, idx) => {
                    output += `\n${idx + 1}. SYNTAX ERROR\n`;
                    output += "-".repeat(80) + "\n";
                    output += `Location: ${issue.location}\n`;
                    output += `Issue: ${issue.issue}\n`;
                    if (issue.tag) {
                        output += `Problematic Tag: ${issue.tag}\n`;
                    }
                });
            } else {
                output += "\nNo malformed notetags found. ✓\n";
            }
            output += "\n\n";
            
            // Script Call Issues
            output += "=".repeat(80) + "\n";
            output += "POTENTIAL SCRIPT CALL ISSUES\n";
            output += "=".repeat(80) + "\n";
            if (this.report.scriptCallIssues.length > 0) {
                this.report.scriptCallIssues.forEach((issue, idx) => {
                    output += `\n${idx + 1}. POTENTIAL ISSUE\n`;
                    output += "-".repeat(80) + "\n";
                    output += `Location: ${issue.location}\n`;
                    output += `Event ID: ${issue.eventId}\n`;
                    output += `Page Index: ${issue.pageIndex}\n`;
                    output += `Command Index: ${issue.commandIndex}\n`;
                    output += `Issue: ${issue.possibleIssue}\n`;
                    output += `Script Preview:\n`;
                    output += `  ${issue.script}...\n`;
                });
            } else {
                output += "\nNo script call issues detected. ✓\n";
            }
            output += "\n\n";
            
            // Footer
            output += "=".repeat(80) + "\n";
            output += "END OF REPORT\n";
            output += "=".repeat(80) + "\n";
            
            // Download the file
            const blob = new Blob([output], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `Plugin_Validation_Report_${new Date().toISOString().slice(0,10)}.txt`;
            document.body.appendChild(a);
            a.click();
            
            // Cleanup
            setTimeout(() => {
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
            }, 100);
            
            console.log('%cReport exported successfully!', 'color: #4CAF50; font-weight: bold;');
            if ($gameMessage && !DataManager.isBattleTest() && !DataManager.isEventTest()) {
                $gameMessage.add("Plugin validation report exported!");
            }
        }
    }

    //=========================================================================
    // Global Access
    //=========================================================================
    
    window.PluginValidator = new PluginValidator();

    //=========================================================================
    // Plugin Commands
    //=========================================================================
    
    PluginManager.registerCommand(pluginName, "runValidation", () => {
        window.PluginValidator.runValidation();
    });

    PluginManager.registerCommand(pluginName, "exportReport", () => {
        window.PluginValidator.exportReport();
    });

})();
