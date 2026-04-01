const fs = require('fs');

// ------------------------------------------
// Core Compiler Engine (Shared with browser)
// ------------------------------------------
let compilerErrors = [];

function lexer(code) {
    const tokens = [];
    let cursor = 0; let line = 1;
    
    while (cursor < code.length) {
        let char = code[cursor];
        if (char === '\n') { line++; cursor++; continue; }
        if (/\s/.test(char)) { cursor++; continue; }
        if (char === '/' && code[cursor + 1] === '/') {
            while (cursor < code.length && code[cursor] !== '\n') { cursor++; } continue;
        }

        if (/[0-9]/.test(char)) {
            let num = ''; while (/[0-9]/.test(code[cursor]) && cursor < code.length) { num += code[cursor++]; }
            tokens.push({ type: 'Number', value: parseInt(num), line: line }); continue;
        }

        if (/[a-zA-Z_]/.test(char)) {
            let id = ''; while (/[a-zA-Z0-9_]/.test(code[cursor]) && cursor < code.length) { id += code[cursor++]; }
            const keywords = ['recipe', 'ingredient', 'pantry', 'taste_test', 'else', 'simmer_until', 'serve', 'plate'];
            if (keywords.includes(id)) tokens.push({ type: 'Keyword', value: id, line: line });
            else tokens.push({ type: 'Identifier', value: id, line: line });
            continue;
        }

        const symbols = {'=':'Assign', '+':'Operator', '-':'Operator', '*':'Operator', '/':'Operator', '>':'Operator', '<':'Operator', '==':'Operator', '!=':'Operator', '>=':'Operator', '<=':'Operator', '(':'ParenOpen', ')':'ParenClose', '{':'BraceOpen', '}':'BraceClose', ';':'Semi', ',':'Comma'};
        let twoChar = code.substr(cursor, 2);
        if (symbols[twoChar]) { tokens.push({ type: symbols[twoChar], value: twoChar, line: line }); cursor += 2; continue; }
        if (symbols[char]) { tokens.push({ type: symbols[char], value: char, line: line }); cursor++; continue; }

        compilerErrors.push(`${line}|Gordon Ramsay screams: "What is this raw garbage?! Unrecognized ingredient '${char}' at index ${cursor}"`);
        cursor++;
    }
    return tokens;
}

function parser(tokens) {
    let current = 0;
    function walk() {
        let token = tokens[current];
        if (token.type === 'Number') { current++; return { type: 'NumericLiteral', value: token.value }; }

        if (token.type === 'Identifier' && tokens[current + 1] && tokens[current + 1].type === 'Assign') {
            let name = token.value; current += 2; let left = walk(); let right = null; let op = null;
            if (tokens[current] && tokens[current].type === 'Operator') { op = tokens[current].value; current++; right = walk(); }
            if (tokens[current] && tokens[current].type === 'Semi') current++;
            return { type: 'Assignment', name: name, expression: right ? { type: 'BinaryExpr', operator: op, left: left, right: right } : left };
        }

        if (token.type === 'Identifier') { current++; return { type: 'Variable', name: token.value }; }

        if (token.type === 'Keyword' && token.value === 'ingredient') {
            current++; let nameToken = tokens[current++];
            if (!nameToken || nameToken.type !== 'Identifier') {
                compilerErrors.push(`${token.line}|Gordon Ramsay screams: Expected an ingredient name!`);
                return { type: 'Declaration', name: 'unknown_ingredient', init: { type: 'NumericLiteral', value: 0 }};
            }
            if (tokens[current] && tokens[current].type === 'Assign') {
                current++; let left = walk(); let op = null; let right = null;
                if (tokens[current] && tokens[current].type === 'Operator') { op = tokens[current].value; current++; right = walk(); }
                let initVal = right ? { type: 'BinaryExpr', operator: op, left: left, right: right } : left;
                if (tokens[current] && tokens[current].type === 'Semi') { current++; } 
                else { compilerErrors.push(`${token.line}|Gordon Ramsay screams: You forgot the semicolon (salt) on your ingredient!`); }
                return { type: 'Declaration', name: nameToken.value, init: initVal };
            } else {
                compilerErrors.push(`${token.line}|Gordon Ramsay screams: Missing '=' in ingredient prep!`);
                return { type: 'Declaration', name: nameToken.value, init: { type: 'NumericLiteral', value: 0 }};
            }
        }

        if (token.type === 'Keyword' && token.value === 'recipe') {
            current++; let name = tokens[current++].value; current++; current++; current++; 
            let body = []; while (tokens[current].type !== 'BraceClose') body.push(walk()); current++; 
            return { type: 'Recipe', name: name, body: body };
        }

        if (token.type === 'Keyword' && token.value === 'taste_test') {
            current++; current++; let left = walk(); let op = tokens[current++].value; let right = walk();
            let condition = { type: 'BinaryExpr', operator: op, left: left, right: right }; current++; current++; 
            let consequent = []; while (tokens[current].type !== 'BraceClose') consequent.push(walk()); current++; 
            let alternate = [];
            if (current < tokens.length && tokens[current].value === 'else') {
                current++; current++; while (tokens[current].type !== 'BraceClose') alternate.push(walk()); current++; 
            }
            return { type: 'IfStatement', condition: condition, consequent: consequent, alternate: alternate };
        }

        if (token.type === 'Keyword' && token.value === 'simmer_until') {
            current++; current++; let left = walk(); let op = tokens[current++].value; let right = walk();
            let condition = { type: 'BinaryExpr', operator: op, left: left, right: right }; current++; current++; 
            let body = []; while (tokens[current].type !== 'BraceClose') body.push(walk()); current++; 
            return { type: 'WhileStatement', condition: condition, body: body };
        }

        if (token.type === 'Keyword' && token.value === 'serve') {
            current++; current++; let arg = walk(); current++; 
            if (tokens[current] && tokens[current].type === 'Semi') current++; return { type: 'ReturnStatement', argument: arg };
        }

        if (token.type === 'Keyword' && token.value === 'plate') {
            current++; current++; let arg = walk(); current++; 
            if (tokens[current] && tokens[current].type === 'Semi') current++; 
            else compilerErrors.push(`${token.line}|Gordon Ramsay screams: Missing semi-colon after plating!`);
            return { type: 'PrintStatement', argument: arg };
        }

        if (token.type === 'Semi') { current++; return null; }
        compilerErrors.push(`${token.line || 1}|Gordon Ramsay screams: "I cannot parse token: ${token.value}"`);
        current++; return { type: 'NumericLiteral', value: 0 };
    }

    let ast = { type: 'Program', body: [] };
    while (current < tokens.length) { let node = walk(); if (node) ast.body.push(node); }
    return ast;
}

function semanticAnalysis(ast) {
    if (compilerErrors.length > 0) throw new Error(compilerErrors.join('\n'));
    let symbolTable = {};
    let annotatedAST = JSON.parse(JSON.stringify(ast));

    function traverseWithScope(node, scope) {
        if (!node) return;
        if (node.type === 'Declaration') {
            if (symbolTable[node.name]) throw new Error(`Too many cooks! Ingredient '${node.name}' is already declared.`);
            symbolTable[node.name] = { type: 'Number', scope: scope };
        }
        if (node.type === 'Assignment' || node.type === 'Variable') {
            let name = node.name || node.value;
            if (!symbolTable[name] && name !== 'unknown_ingredient') throw new Error(`Gordon screams: "Where is the ${name}?! It's not in the pantry!"`);
        }
        if (node.body && Array.isArray(node.body)) node.body.forEach(child => traverseWithScope(child, scope));
        if (node.consequent) node.consequent.forEach(child => traverseWithScope(child, scope + "_if"));
        if (node.alternate) node.alternate.forEach(child => traverseWithScope(child, scope + "_else"));
    }

    annotatedAST.body.forEach(n => {
        if (n.type === 'Recipe') { symbolTable[n.name] = { type: 'Recipe (Function)', scope: 'Global' }; traverseWithScope(n, n.name); } 
        else { traverseWithScope(n, 'Global'); }
    });
    return { annotatedAST, symbolTable };
}

function generateTAC(ast) {
    let tac = []; let tempCount = 1; let labelCount = 1;
    function newTemp() { return `t${tempCount++}`; }
    function newLabel() { return `L${labelCount++}`; }

    function gen(node) {
        if (!node) return;
        if (node.type === 'NumericLiteral') return node.value;
        if (node.type === 'Variable') return node.name;
        if (node.type === 'BinaryExpr') {
            let v1 = gen(node.left); let v2 = gen(node.right); let t = newTemp();
            tac.push(`${t} = ${v1} ${node.operator} ${v2}`); return t;
        }
        if (node.type === 'Declaration') { tac.push(`${node.name} = ${gen(node.init)}`); }
        if (node.type === 'Assignment') { tac.push(`${node.name} = ${gen(node.expression)}`); }
        if (node.type === 'IfStatement') {
            let condTemp = gen(node.condition); let lElse = newLabel(); let lEnd = newLabel();
            tac.push(`IF_FALSE ${condTemp} GOTO ${lElse}`); node.consequent.forEach(gen);
            tac.push(`GOTO ${lEnd}`); tac.push(`${lElse}:`);
            if (node.alternate) node.alternate.forEach(gen); tac.push(`${lEnd}:`);
        }
        if (node.type === 'WhileStatement') {
            let lStart = newLabel(); let lEnd = newLabel(); tac.push(`${lStart}:`);
            let condTemp = gen(node.condition); tac.push(`IF_FALSE ${condTemp} GOTO ${lEnd}`);
            node.body.forEach(gen); tac.push(`GOTO ${lStart}`); tac.push(`${lEnd}:`);
        }
        if (node.type === 'ReturnStatement') { tac.push(`RETURN ${gen(node.argument)}`); }
        if (node.type === 'PrintStatement') { tac.push(`PRINT ${gen(node.argument)}`); }
        if (node.type === 'Recipe') { tac.push(`FUNC ${node.name}:`); node.body.forEach(gen); tac.push(`END FUNC`); }
    }
    ast.body.forEach(gen);
    return tac;
}

function optimize(tac, ast) {
    let optimized = [];
    for(let i=0; i<tac.length; i++) {
        let line = tac[i];
        if (line.includes("= 0") && line.startsWith("warning")) optimized.push(line + "   // Opt: Kept constant");
        else optimized.push(line);
    }
    return { optimizedTac: optimized };
}

function dagOptimizeAssembly(asm) {
    let optimizedAsm = []; let dagLog = ["--- DAG Post-Codegen Register Minimization Pass ---"];
    let lastStored = null; 
    for (let i = 0; i < asm.length; i++) {
        let line = asm[i];
        if (line.startsWith('  STORE [')) {
            let match = line.match(/STORE \[(.*?)\], (R\d)/);
            if (match) lastStored = { var: match[1], reg: match[2] };
            optimizedAsm.push(line); continue;
        }
        if (line.startsWith('  LOAD ')) {
            let match = line.match(/LOAD (R\d), \[(.*?)\]/);
            if (match) {
                let targetReg = match[1]; let memoryVar = match[2];
                if (lastStored && lastStored.var === memoryVar && targetReg !== lastStored.reg) {
                    dagLog.push(`[DAG Opt] Bypassed memory fetch for '${memoryVar}' by mapping ${targetReg} directly to ${lastStored.reg}.`);
                    optimizedAsm.push(`  MOV ${targetReg}, ${lastStored.reg}  ; [DAG reused memory]`);
                    lastStored = null; continue;
                }
            }
        }
        if (!line.startsWith('  STORE')) lastStored = null; 
        optimizedAsm.push(line);
    }
    dagLog.push(`\nAssembly reduced from ${asm.length} to ${optimizedAsm.length} lines via DAG map.`);
    return { optimizedAsm, dagLog: dagLog.join('\n') };
}

function generateAssembly(optimizedTac) {
    let asm = [];
    asm.push("; --- TARGET: CHEF'S CUSTOM CPU ISA ---"); asm.push(".text"); asm.push(".global main");
    
    optimizedTac.forEach(line => {
        if (line.endsWith(':')) { asm.push(line); return; }
        if (line.startsWith('FUNC')) { asm.push(`${line.split(' ')[1]}`); asm.push(`  PUSH BP`); asm.push(`  MOV BP, SP`); return; }
        if (line.startsWith('END FUNC')) { asm.push(`  POP BP`); asm.push(`  RET`); return; }
        if (line.startsWith('RETURN')) { asm.push(`  MOV R0, [${line.split(' ')[1]}]`); asm.push(`  RET`); return; }

        if (line.includes('=')) {
            let parts = line.split('='); let left = parts[0].trim(); let right = parts[1].trim();
            if (right.includes(' ')) {
                let ops = right.split(' '); let v1 = ops[0]; let op = ops[1]; let v2 = ops[2];
                asm.push(`  LOAD R1, [${v1}]`);
                if (!isNaN(v2)) asm.push(`  LOAD R2, #${v2}`); else asm.push(`  LOAD R2, [${v2}]`);
                if (op === '+') asm.push(`  ADD R3, R1, R2`);
                if (op === '-') asm.push(`  SUB R3, R1, R2`);
                if (op === '*') asm.push(`  MUL R3, R1, R2`);
                if (op === '/') asm.push(`  DIV R3, R1, R2`);
                if (op === '>') asm.push(`  CMP_GT R3, R1, R2`);
                if (op === '<') asm.push(`  CMP_LT R3, R1, R2`);
                if (op === '>=') asm.push(`  CMP_GE R3, R1, R2`);
                if (op === '<=') asm.push(`  CMP_LE R3, R1, R2`);
                if (op === '==') asm.push(`  CMP_EQ R3, R1, R2`);
                if (op === '!=') asm.push(`  CMP_NE R3, R1, R2`);
                asm.push(`  STORE [${left}], R3`);
            } else {
                if (!isNaN(right)) asm.push(`  LOAD R1, #${right}`); else asm.push(`  LOAD R1, [${right}]`); 
                asm.push(`  STORE [${left}], R1`); 
            }
            return;
        }

        if (line.startsWith('PRINT')) {
            let val = line.split(' ')[1];
            if (!isNaN(val)) asm.push(`  LOAD R1, #${val}`); else asm.push(`  LOAD R1, [${val}]`);
            asm.push(`  OUT R1`); return;
        }

        if (line.startsWith('IF_FALSE')) {
            let parts = line.split(' '); let temp = parts[1]; let label = parts[3];
            asm.push(`  LOAD R1, [${temp}]`); asm.push(`  ISZERO R1`); asm.push(`  JMPZ ${label}`); return;
        }

        if (line.startsWith('GOTO')) { asm.push(`  JMP ${line.split(' ')[1]}`); return; }
    });
    return asm;
}

function runAssembly(asm) {
    let memory = {}; let registers = { R0: 0, R1: 0, R2: 0, R3: 0, FLAG_Z: 0 };
    let output = []; let pc = 0;
    
    let labels = {};
    for (let i = 0; i < asm.length; i++) {
        let line = asm[i].trim();
        if (line.endsWith(':')) labels[line.substring(0, line.length - 1)] = i;
    }
    
    let execCount = 0;
    while (pc < asm.length && execCount < 50000) {
        execCount++; let line = asm[pc].trim();
        
        if (!line || line.startsWith(';') || line.startsWith('.') || line.endsWith(':') || 
            line === 'PUSH BP' || line === 'POP BP' || line.startsWith('FUNC') || 
            line === 'END FUNC' || line === 'MOV BP, SP') {
            pc++; continue;
        }

        let getVal = (op) => {
            if (op.startsWith('#')) return parseInt(op.substring(1));
            if (op.startsWith('[')) return memory[op.substring(1, op.length - 1)] || 0;
            if (registers[op] !== undefined) return registers[op];
            return 0;
        };

        if (line.startsWith('LOAD')) {
            let parts = line.substring(5).split(',');
            registers[parts[0].trim()] = getVal(parts[1].trim());
        } else if (line.startsWith('MOV') && line.includes(',')) {
            let parts = line.substring(4).split(',');
            registers[parts[0].trim()] = registers[parts[1].trim().split(' ')[0]];
        } else if (line.startsWith('STORE')) {
            let parts = line.substring(6).split(','); let dest = parts[0].trim();
            memory[dest.substring(1, dest.length - 1)] = registers[parts[1].trim()];
        } else if (line.startsWith('ADD')) {
            let p = line.substring(4).split(','); registers[p[0].trim()] = registers[p[1].trim()] + registers[p[2].trim()];
        } else if (line.startsWith('SUB')) {
            let p = line.substring(4).split(','); registers[p[0].trim()] = registers[p[1].trim()] - registers[p[2].trim()];
        } else if (line.startsWith('MUL')) {
            let p = line.substring(4).split(','); registers[p[0].trim()] = registers[p[1].trim()] * registers[p[2].trim()];
        } else if (line.startsWith('DIV')) {
            let p = line.substring(4).split(','); registers[p[0].trim()] = Math.floor(registers[p[1].trim()] / registers[p[2].trim()]);
        } else if (line.startsWith('CMP_')) {
            let p = line.substring(7).split(','); let rDest = p[0].trim(); let v1 = registers[p[1].trim()]; let v2 = registers[p[2].trim()];
            let op = line.substring(4, 6);
            if (op === 'GT') registers[rDest] = v1 > v2 ? 1 : 0;
            if (op === 'LT') registers[rDest] = v1 < v2 ? 1 : 0;
            if (op === 'GE') registers[rDest] = v1 >= v2 ? 1 : 0;
            if (op === 'LE') registers[rDest] = v1 <= v2 ? 1 : 0;
            if (op === 'EQ') registers[rDest] = v1 === v2 ? 1 : 0;
            if (op === 'NE') registers[rDest] = v1 !== v2 ? 1 : 0;
        } else if (line.startsWith('OUT')) {
            output.push(registers[line.substring(4).trim()]);
        } else if (line.startsWith('ISZERO')) {
            registers['FLAG_Z'] = registers[line.substring(7).trim()] === 0 ? 1 : 0;
        } else if (line.startsWith('JMPZ')) {
            if (registers['FLAG_Z'] === 1) { pc = labels[line.substring(5).trim()]; continue; }
        } else if (line.startsWith('JMP')) {
            pc = labels[line.substring(4).trim()]; continue;
        }
        pc++;
    }
    if (execCount >= 50000) output.push("--- INFINITE LOOP INTERCEPTED ---");
    return output;
}

// ------------------------------------------
// CLI Runner wrapper
// ------------------------------------------
function main() {
    console.log("------------------------------------------------");
    console.log("👨‍🍳 CHEF'S KITCHEN CLI COMPILER 👨‍🍳");
    console.log("------------------------------------------------\n");

    const args = process.argv.slice(2);
    if (args.length === 0) {
        console.log("Gordon Ramsay Screams: You forgot to hand me the recipe file!");
        console.log("Usage: node chef-cli.js <file.chef>\n");
        process.exit(1);
    }
    
    const file = args[0];
    if (!fs.existsSync(file)) {
        console.log(`Gordon Ramsay Screams: I can't find that recipe! (${file})\n`);
        process.exit(1);
    }

    const code = fs.readFileSync(file, 'utf8');

    try {
        compilerErrors = [];
        console.log(`> Cooking recipe: ${file}`);
        const tokens = lexer(code);
        const ast = parser(tokens);
        const { annotatedAST } = semanticAnalysis(ast);
        const tac = generateTAC(annotatedAST);
        const { optimizedTac } = optimize(tac, annotatedAST);
        const asm = generateAssembly(optimizedTac);
        const { optimizedAsm, dagLog } = dagOptimizeAssembly(asm);
        console.log("\n" + dagLog);
        const outputLines = runAssembly(optimizedAsm);

        console.log("\n=== 🍽️ EXECUTION RESULTS 🍽️ ===");
        if (outputLines.length > 0) {
            outputLines.forEach(l => console.log(l));
        } else {
            console.log("Recipe finished cooking with no output (nothing was plated).");
        }
    } catch (e) {
        console.error("\n[COMPILATION FAILED]");
        console.error(e.message);
        process.exit(1);
    }
}

main();
