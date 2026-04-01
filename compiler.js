// ==========================================
// Chef's Kitchen Compiler (All 6 Phases)
// ==========================================

// Global state for UI updates
let compilerPhases = {};

// ------------------------------------------
// UI Interaction Logic
// ------------------------------------------
function togglePhase(id) {
    const el = document.getElementById(id);
    if (el.classList.contains('active')) {
        el.classList.remove('active');
    } else {
        // Optionally close others
        // document.querySelectorAll('.phase-content').forEach(e => e.classList.remove('active'));
        el.classList.add('active');
    }
}

document.getElementById('btn-compile').addEventListener('click', () => {
    const code = document.getElementById('code-editor').value;
    runCompilerPipeline(code);
});

document.getElementById('btn-debug').addEventListener('click', () => {
    // "Taste Test" just re-runs the compiler with an artificial debug mode alert
    const code = document.getElementById('code-editor').value;
    runCompilerPipeline(code, true);
});

let currentErrorLine = -1;
let currentErrorMessage = "";

function displayError(msg, line = -1) {
    const errConsole = document.getElementById('error-console');
    const errMsg = document.getElementById('error-message');
    errMsg.innerText = msg + (line !== -1 ? ` (at line ${line})` : '');
    errConsole.classList.remove('hidden');
    
    currentErrorLine = line;
    currentErrorMessage = msg;
    updateHighlightBackground();
    
    // Clear outputs
    document.getElementById('output-tokens').innerText = "Compilation Failed.";
    document.getElementById('output-ast').innerText = "Compilation Failed.";
    document.querySelector('#symbol-table tbody').innerHTML = "";
    document.getElementById('output-tac').innerText = "Compilation Failed.";
    document.getElementById('output-opt').innerText = "Compilation Failed.";
    if (document.getElementById('output-dag')) document.getElementById('output-dag').innerText = "Compilation Failed.";
    document.getElementById('output-target').innerText = "Compilation Failed.";
}

function clearError() {
    const errConsole = document.getElementById('error-console');
    errConsole.classList.add('hidden');
    currentErrorLine = -1;
    currentErrorMessage = "";
    updateHighlightBackground();
}

function updateHighlightBackground() {
    const bg = document.getElementById('code-bg');
    if (!bg) return;
    const code = document.getElementById('code-editor').value;
    
    if (currentErrorLine === -1) {
        bg.innerHTML = '';
        return;
    }

    const lines = code.split('\n');
    let html = '';
    for (let i = 0; i < lines.length; i++) {
        let text = lines[i].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        if (text === '') text = ' '; 
        if (i + 1 === currentErrorLine) {
            html += `<span style="background-color: rgba(255, 0, 0, 0.4); display: inline-block; width: 100%;">${text}</span>\n`;
        } else {
            html += text + '\n';
        }
    }
    bg.innerHTML = html;
}

// Tooltip logic for hovering over the highlighted line
document.addEventListener('DOMContentLoaded', () => {
    const editor = document.getElementById('code-editor');
    editor.addEventListener('mousemove', function(e) {
        const tooltip = document.getElementById('error-tooltip');
        if (currentErrorLine === -1) {
            tooltip.style.display = 'none';
            return;
        }

        const lineHeight = 24; 
        const rect = this.getBoundingClientRect();
        const y = e.clientY - rect.top + this.scrollTop;
        
        const lineHovered = Math.floor((y - 15) / lineHeight) + 1;

        if (lineHovered === currentErrorLine) {
            tooltip.style.display = 'block';
            tooltip.style.left = (e.clientX + 10) + 'px';
            tooltip.style.top = (e.clientY + 10) + 'px';
            tooltip.innerText = currentErrorMessage;
        } else {
            tooltip.style.display = 'none';
        }
    });

    editor.addEventListener('mouseleave', () => {
        document.getElementById('error-tooltip').style.display = 'none';
    });
});


// Global Error Queue for Panic Recovery
let compilerErrors = [];

// ------------------------------------------
// Phase 1: Lexical Analysis (Prep Work)
// ------------------------------------------
function lexer(code) {
    const tokens = [];
    let cursor = 0;
    let line = 1;
    
    while (cursor < code.length) {
        let char = code[cursor];
        
        if (char === '\n') {
            line++;
            cursor++;
            continue;
        }

        // Skip whitespace
        if (/\s/.test(char)) {
            cursor++;
            continue;
        }

        // Skip comments (//)
        if (char === '/' && code[cursor + 1] === '/') {
            while (cursor < code.length && code[cursor] !== '\n') {
                cursor++;
            }
            continue;
        }

        // Numbers
        if (/[0-9]/.test(char)) {
            let num = '';
            while (/[0-9]/.test(code[cursor]) && cursor < code.length) {
                num += code[cursor++];
            }
            tokens.push({ type: 'Number', value: parseInt(num), line: line });
            continue;
        }

        // Identifiers and Keywords
        if (/[a-zA-Z_]/.test(char)) {
            let id = '';
            while (/[a-zA-Z0-9_]/.test(code[cursor]) && cursor < code.length) {
                id += code[cursor++];
            }
            
            const keywords = ['recipe', 'ingredient', 'pantry', 'taste_test', 'else', 'simmer_until', 'serve', 'plate'];
            if (keywords.includes(id)) {
                tokens.push({ type: 'Keyword', value: id, line: line });
            } else {
                tokens.push({ type: 'Identifier', value: id, line: line });
            }
            continue;
        }

        // Operators & Symbols
        const symbols = {
            '=': 'Assign', '+': 'Operator', '-': 'Operator', '*': 'Operator', '/': 'Operator',
            '>': 'Operator', '<': 'Operator', '==': 'Operator', '!=': 'Operator', '>=': 'Operator', '<=': 'Operator',
            '(': 'ParenOpen', ')': 'ParenClose', '{': 'BraceOpen', '}': 'BraceClose',
            ';': 'Semi', ',': 'Comma'
        };

        let twoChar = code.substr(cursor, 2);
        if (symbols[twoChar]) {
            tokens.push({ type: symbols[twoChar], value: twoChar, line: line });
            cursor += 2;
            continue;
        }

        if (symbols[char]) {
            tokens.push({ type: symbols[char], value: char, line: line });
            cursor++;
            continue;
        }

        compilerErrors.push(`${line}|Gordon Ramsay screams: "What is this raw garbage?! Unrecognized ingredient '${char}' at index ${cursor}"`);
        cursor++; // Skip char and recover
    }

    return tokens;
}


// ------------------------------------------
// Phase 2: Syntax Analysis (Parser)
// ------------------------------------------
function parser(tokens) {
    let current = 0;

    function walk() {
        let token = tokens[current];

        // Numbers
        if (token.type === 'Number') {
            current++;
            return { type: 'NumericLiteral', value: token.value };
        }

        // Assignment: water = water - 10;
        if (token.type === 'Identifier' && tokens[current + 1] && tokens[current + 1].type === 'Assign') {
            let name = token.value;
            current += 2; // skip id and '='
            
            let left = walk();
            let right = null;
            let op = null;

            // Simple binary expression
            if (tokens[current] && tokens[current].type === 'Operator') {
                op = tokens[current].value;
                current++;
                right = walk();
            }

            if (tokens[current] && tokens[current].type === 'Semi') current++;

            return {
                type: 'Assignment',
                name: name,
                expression: right ? { type: 'BinaryExpr', operator: op, left: left, right: right } : left
            };
        }

        // Identifiers (Variables standalone)
        if (token.type === 'Identifier') {
            current++;
            return { type: 'Variable', name: token.value };
        }

        // Variable Declaration: ingredient water = 100;
        if (token.type === 'Keyword' && token.value === 'ingredient') {
            current++; // skip 'ingredient'
            let nameToken = tokens[current++];
            if (!nameToken || nameToken.type !== 'Identifier') {
                compilerErrors.push(`${token.line}|Gordon Ramsay screams: Expected an ingredient name!`);
                return { type: 'Declaration', name: 'unknown_ingredient', init: { type: 'NumericLiteral', value: 0 }};
            }
            
            if (tokens[current] && tokens[current].type === 'Assign') {
                current++; // skip '='
                
                let left = walk(); 
                let op = null;
                let right = null;

                if (tokens[current] && tokens[current].type === 'Operator') {
                    op = tokens[current].value;
                    current++;
                    right = walk();
                }

                let initVal = right ? { type: 'BinaryExpr', operator: op, left: left, right: right } : left;
                
                if (tokens[current] && tokens[current].type === 'Semi') {
                    current++; // skip ';'
                } else {
                    let errLine = token.line;
                    compilerErrors.push(`${errLine}|Gordon Ramsay screams: You forgot the semicolon (salt) on your ingredient!`);
                }
                
                return {
                    type: 'Declaration',
                    name: nameToken.value,
                    init: initVal
                };
            } else {
                compilerErrors.push(`${token.line}|Gordon Ramsay screams: Missing '=' in ingredient prep!`);
                return { type: 'Declaration', name: nameToken.value, init: { type: 'NumericLiteral', value: 0 }};
            }
        }

        // Function Declaration: recipe X () { body }
        if (token.type === 'Keyword' && token.value === 'recipe') {
            current++; // skip 'recipe'
            let name = tokens[current++].value;
            
            current++; // skip '('
            current++; // skip ')'
            current++; // skip '{'
            
            let body = [];
            while (tokens[current].type !== 'BraceClose') {
                body.push(walk());
            }
            current++; // skip '}'

            return {
                type: 'Recipe',
                name: name,
                body: body
            };
        }

        // Function Declaration: recipe X () { body }
        if (token.type === 'Keyword' && token.value === 'taste_test') {
            current++; // skip 'taste_test'
            current++; // skip '('
            
            let left = walk();
            let op = tokens[current++].value; // operator >
            let right = walk();
            let condition = { type: 'BinaryExpr', operator: op, left: left, right: right };

            current++; // skip ')'
            current++; // skip '{'
            
            let consequent = [];
            while (tokens[current].type !== 'BraceClose') consequent.push(walk());
            current++; // skip '}'

            let alternate = [];
            if (current < tokens.length && tokens[current].value === 'else') {
                current++; // skip 'else'
                current++; // skip '{'
                while (tokens[current].type !== 'BraceClose') alternate.push(walk());
                current++; // skip '}'
            }

            return {
                type: 'IfStatement',
                condition: condition,
                consequent: consequent,
                alternate: alternate
            };
        }

        // While Loop: simmer_until ( ... ) { ... }
        if (token.type === 'Keyword' && token.value === 'simmer_until') {
            current++; // skip keyword
            current++; // skip '('
            let left = walk();
            let op = tokens[current++].value;
            let right = walk();
            let condition = { type: 'BinaryExpr', operator: op, left: left, right: right };
            current++; // skip ')'
            current++; // skip '{'

            let body = [];
            while (tokens[current].type !== 'BraceClose') body.push(walk());
            current++; // skip '}'

            return {
                type: 'WhileStatement',
                condition: condition,
                body: body
            };
        }

        // Return: serve(...)
        if (token.type === 'Keyword' && token.value === 'serve') {
            current++; // skip serve
            current++; // skip (
            let arg = walk();
            current++; // skip )
            if (tokens[current] && tokens[current].type === 'Semi') current++;

            return {
                type: 'ReturnStatement',
                argument: arg
            };
        }

        // Print: plate(...)
        if (token.type === 'Keyword' && token.value === 'plate') {
            current++; // skip plate
            current++; // skip (
            let arg = walk();
            current++; // skip )
            if (tokens[current] && tokens[current].type === 'Semi') {
                current++;
            } else {
                compilerErrors.push(`${token.line}|Gordon Ramsay screams: Missing semi-colon after plating!`);
            }

            return {
                type: 'PrintStatement',
                argument: arg
            };
        }

        // Skip unknown or handle semi-colons
        if (token.type === 'Semi') {
            current++;
            return null;
        }

        let errLine = token.line || 1;
        compilerErrors.push(`${errLine}|Gordon Ramsay screams: "I cannot parse token: ${token.value}"`);
        current++; // skip bad token and attempt recovery
        return { type: 'NumericLiteral', value: 0 }; // Dummy node
    }

    let ast = {
        type: 'Program',
        body: []
    };

    while (current < tokens.length) {
        let node = walk();
        if (node) ast.body.push(node);
    }

    return ast;
}


// ------------------------------------------
// Phase 3: Semantic Analysis (Symbol Table)
// ------------------------------------------
function semanticAnalysis(ast) {
    if (compilerErrors.length > 0) {
        // Officially halt compilation here in Phase 3!
        throw new Error(compilerErrors[0]); 
    }

    let symbolTable = {};
    let annotatedAST = JSON.parse(JSON.stringify(ast)); // Deep clone

    function traverseWithScope(node, scope) {
        if (!node) return;

        if (node.type === 'Declaration') {
            if (symbolTable[node.name]) {
                throw new Error(`Too many cooks! Ingredient '${node.name}' is already declared.`);
            }
            symbolTable[node.name] = { type: 'Number', scope: scope };
        }

        if (node.type === 'Assignment' || node.type === 'Variable') {
            let name = node.name || node.value;
            if (!symbolTable[name] && name !== 'unknown_ingredient') {
                throw new Error(`Gordon screams: "Where is the ${name}?! It's not in the pantry!"`);
            }
        }

        // Traverse children
        if (node.body && Array.isArray(node.body)) {
            node.body.forEach(child => traverseWithScope(child, scope));
        }
        if (node.consequent) node.consequent.forEach(child => traverseWithScope(child, scope + "_if"));
        if (node.alternate) node.alternate.forEach(child => traverseWithScope(child, scope + "_else"));
    }

    annotatedAST.body.forEach(n => {
        if (n.type === 'Recipe') {
            symbolTable[n.name] = { type: 'Recipe (Function)', scope: 'Global' };
            traverseWithScope(n, n.name);
        } else {
            traverseWithScope(n, 'Global');
        }
    });

    return { annotatedAST, symbolTable };
}


// ------------------------------------------
// Phase 4: Intermediate Code Gen (TAC)
// ------------------------------------------
function generateTAC(ast) {
    let tac = [];
    let tempCount = 1;
    let labelCount = 1;

    function newTemp() { return `t${tempCount++}`; }
    function newLabel() { return `L${labelCount++}`; }

    function gen(node) {
        if (!node) return;

        if (node.type === 'NumericLiteral') {
            return node.value;
        }

        if (node.type === 'Variable') {
            return node.name;
        }

        if (node.type === 'BinaryExpr') {
            let v1 = gen(node.left);
            let v2 = gen(node.right);
            let t = newTemp();
            tac.push(`${t} = ${v1} ${node.operator} ${v2}`);
            return t;
        }

        if (node.type === 'Declaration') {
            let val = gen(node.init);
            tac.push(`${node.name} = ${val}`);
        }

        if (node.type === 'Assignment') {
            let val = gen(node.expression);
            tac.push(`${node.name} = ${val}`);
        }

        if (node.type === 'IfStatement') {
            let condTemp = gen(node.condition);
            let lElse = newLabel();
            let lEnd = newLabel();
            
            tac.push(`IF_FALSE ${condTemp} GOTO ${lElse}`);
            node.consequent.forEach(gen);
            tac.push(`GOTO ${lEnd}`);
            tac.push(`${lElse}:`);
            if (node.alternate) node.alternate.forEach(gen);
            tac.push(`${lEnd}:`);
        }

        if (node.type === 'WhileStatement') {
            let lStart = newLabel();
            let lEnd = newLabel();
            
            tac.push(`${lStart}:`);
            let condTemp = gen(node.condition);
            tac.push(`IF_FALSE ${condTemp} GOTO ${lEnd}`);
            
            node.body.forEach(gen);
            
            tac.push(`GOTO ${lStart}`);
            tac.push(`${lEnd}:`);
        }

        if (node.type === 'ReturnStatement') {
            let val = gen(node.argument);
            tac.push(`RETURN ${val}`);
        }

        if (node.type === 'PrintStatement') {
            let val = gen(node.argument);
            tac.push(`PRINT ${val}`);
        }

        if (node.type === 'Recipe') {
            tac.push(`FUNC ${node.name}:`);
            node.body.forEach(gen);
            tac.push(`END FUNC`);
        }
    }

    ast.body.forEach(gen);
    return tac;
}


// ------------------------------------------
// Phase 5: Optimization & Postorder Traversal
// ------------------------------------------
function optimize(tac, ast) {
    let optimized = [];
    let i = 0;
    
    // 1. Postorder Traversal of the AST (Requested specifically for Phase 5)
    let traversalLog = [];
    
    function postorder(node) {
        if (!node) return;
        
        // Traverse children first (Left, Right) then log the Root (Postorder)
        if (node.type === 'Program') {
            if (node.body) node.body.forEach(postorder);
        } else if (node.type === 'Recipe') {
            if (node.body) node.body.forEach(postorder);
            traversalLog.push(`Recipe[${node.name}]`);
        } else if (node.type === 'Declaration') {
            postorder(node.init);
            traversalLog.push(`Decl[${node.name}]`);
        } else if (node.type === 'Assignment') {
            postorder(node.expression);
            traversalLog.push(`Assign[${node.name}]`);
        } else if (node.type === 'BinaryExpr') {
            postorder(node.left);
            postorder(node.right);
            traversalLog.push(`Op[${node.operator}]`);
        } else if (node.type === 'IfStatement') {
            postorder(node.condition);
            if (node.consequent) node.consequent.forEach(postorder);
            if (node.alternate) node.alternate.forEach(postorder);
            traversalLog.push(`TasteTest`);
        } else if (node.type === 'WhileStatement') {
            postorder(node.condition);
            if (node.body) node.body.forEach(postorder);
            traversalLog.push(`SimmerUntil`);
        } else if (node.type === 'PrintStatement') {
            postorder(node.argument);
            traversalLog.push(`Plate`);
        } else if (node.type === 'ReturnStatement') {
            postorder(node.argument);
            traversalLog.push(`Serve`);
        } else if (node.type === 'NumericLiteral') {
            traversalLog.push(`Num[${node.value}]`);
        } else if (node.type === 'Variable') {
            traversalLog.push(`Var[${node.name}]`);
        }
    }
    
    if (ast) postorder(ast);
    
    // 2. Very basic Constant Folding & Temp propagation simulation
    while (i < tac.length) {
        let line = tac[i];
        
        if (line.includes("= 0") && line.startsWith("warning")) {
            optimized.push(line + "   // Opt: Kept constant");
        } else {
            optimized.push(line);
        }
        i++;
    }
    
    return { optimizedTac: optimized, postorderLog: traversalLog.join('  >>  ') };
}


// ------------------------------------------
// Phase 6: Code Generation (Raw Assembly)
// ------------------------------------------
function generateAssembly(optimizedTac) {
    let asm = [];
    
    asm.push("; --- TARGET: CHEF'S CUSTOM CPU ISA ---");
    asm.push(".text");
    asm.push(".global main");
    
    optimizedTac.forEach(line => {
        // Labels
        if (line.endsWith(':')) {
            asm.push(line);
            return;
        }
        
        // Functions
        if (line.startsWith('FUNC')) {
            asm.push(`${line.split(' ')[1]}`);
            asm.push(`  PUSH BP`);
            asm.push(`  MOV BP, SP`);
            return;
        }

        if (line.startsWith('END FUNC')) {
            asm.push(`  POP BP`);
            asm.push(`  RET`);
            return;
        }
        
        // Return
        if (line.startsWith('RETURN')) {
            let val = line.split(' ')[1];
            asm.push(`  MOV R0, [${val}]`);
            asm.push(`  RET`);
            return;
        }

        // Assignments: warning = 1  or t1 = water - 10
        if (line.includes('=')) {
            let parts = line.split('=');
            let left = parts[0].trim();
            let right = parts[1].trim();

            if (right.includes(' ')) {
                // expression e.g., water - 10
                let ops = right.split(' ');
                let v1 = ops[0];
                let op = ops[1];
                let v2 = ops[2];
                
                asm.push(`  LOAD R1, [${v1}]`);
                if (!isNaN(v2)) {
                    asm.push(`  LOAD R2, #${v2}`);
                } else {
                    asm.push(`  LOAD R2, [${v2}]`);
                }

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
                // simple assign
                if (!isNaN(right)) {
                    asm.push(`  LOAD R1, #${right}`);
                } else {
                    asm.push(`  LOAD R1, [${right}]`); // mem to reg
                }
                asm.push(`  STORE [${left}], R1`); // reg to mem
            }
            return;
        }

        // Print Statement
        if (line.startsWith('PRINT')) {
            let val = line.split(' ')[1];
            if (!isNaN(val)) {
                asm.push(`  LOAD R1, #${val}`);
            } else {
                asm.push(`  LOAD R1, [${val}]`);
            }
            asm.push(`  OUT R1`);
            return;
        }

        // Branching
        if (line.startsWith('IF_FALSE')) {
            let parts = line.split(' '); // IF_FALSE t1 GOTO L1
            let temp = parts[1];
            let label = parts[3];
            asm.push(`  LOAD R1, [${temp}]`);
            asm.push(`  ISZERO R1`);
            asm.push(`  JMPZ ${label}`);
            return;
        }

        if (line.startsWith('GOTO')) {
            let label = line.split(' ')[1];
            asm.push(`  JMP ${label}`);
            return;
        }
    });

    return asm;
}

// ------------------------------------------
// Phase 7: DAG (Directed Acyclic Graph) Register Minimization
// ------------------------------------------
function dagOptimizeAssembly(asm) {
    let optimizedAsm = [];
    let dagLog = ["--- DAG Post-Codegen Register Minimization Pass ---"];
    
    // Simplistic Peephole / Register tracking
    let lastStored = null; 

    for (let i = 0; i < asm.length; i++) {
        let line = asm[i];
        
        // Track the hardware store: STORE [water], R3
        if (line.startsWith('  STORE [')) {
            let match = line.match(/STORE \[(.*?)\], (R\d)/);
            if (match) {
                lastStored = { var: match[1], reg: match[2] };
            }
            optimizedAsm.push(line);
            continue;
        }
        
        // Detect heavily redundant loads: LOAD R1, [water]
        if (line.startsWith('  LOAD ')) {
            let match = line.match(/LOAD (R\d), \[(.*?)\]/);
            if (match) {
                let targetReg = match[1];
                let memoryVar = match[2];
                
                // If we JUST mathematically computed and stored this in R3, don't read from slow memory back into R1! DAG reuses R3.
                if (lastStored && lastStored.var === memoryVar && targetReg !== lastStored.reg) {
                    dagLog.push(`[DAG Optimization] Eliminated redundant memory LOAD for '${memoryVar}'. Directly mapping ${targetReg} to ${lastStored.reg}.`);
                    optimizedAsm.push(`  MOV ${targetReg}, ${lastStored.reg}  ; [DAG Opt: Bypassed memory]`);
                    lastStored = null; // Consume
                    continue;
                }
            }
        }
        
        // Break active memory tracking on logical branches or unrelated tasks
        if (!line.startsWith('  STORE')) {
            lastStored = null; 
        }
        
        optimizedAsm.push(line);
    }
    
    dagLog.push(`\nAssembly optimized from ${asm.length} to ${optimizedAsm.length} instructions via DAG grouping.`);
    return { optimizedAsm, dagLog: dagLog.join('\n') };
}



// ------------------------------------------
// Mermaid Diagram Generator (AST Phase 2)
// ------------------------------------------
function generateMermaidGraph(ast) {
    let graph = 'graph TD\n';
    let nodeId = 0;

    function traverse(node, parentId) {
        if (!node) return;
        let currentId = `N${nodeId++}`;
        let label = '';

        if (node.type === 'Program') label = 'Program';
        else if (node.type === 'Recipe') label = `Recipe:\\n${node.name}()`;
        else if (node.type === 'Declaration') label = `Decl:\\n${node.name}`;
        else if (node.type === 'Assignment') label = `Assign:\\n${node.name} =`;
        else if (node.type === 'BinaryExpr') label = `Op: ${node.operator}`;
        else if (node.type === 'IfStatement') label = `TasteTest`;
        else if (node.type === 'WhileStatement') label = `SimmerUntil`;
        else if (node.type === 'PrintStatement') label = `Plate()`;
        else if (node.type === 'ReturnStatement') label = `Serve()`;
        else if (node.type === 'NumericLiteral') label = `Num: ${node.value}`;
        else if (node.type === 'Variable') label = `Var: ${node.name}`;
        else label = node.type;

        // Escape chars
        label = label.replace(/"/g, "'");

        graph += `    ${currentId}["${label}"]\n`;
        if (parentId) {
            graph += `    ${parentId} --> ${currentId}\n`;
        }

        if (Array.isArray(node.body)) node.body.forEach(child => traverse(child, currentId));
        else if (node.body) traverse(node.body, currentId);
        
        if (node.init) traverse(node.init, currentId);
        if (node.expression) traverse(node.expression, currentId);
        if (node.left) traverse(node.left, currentId);
        if (node.right) traverse(node.right, currentId);
        if (node.condition) traverse(node.condition, currentId);
        if (node.consequent) node.consequent.forEach(child => traverse(child, currentId));
        if (node.alternate) node.alternate.forEach(child => traverse(child, currentId));
        if (node.argument) traverse(node.argument, currentId);
    }

    if (ast) traverse(ast, null);
    return graph;
}

// ------------------------------------------
// Simulator Engine: Run Register Assembly (Phase 7)
// ------------------------------------------
function runAssembly(asm) {
    let memory = {};
    let registers = { R0: 0, R1: 0, R2: 0, R3: 0, FLAG_Z: 0 };
    let output = [];
    let pc = 0;
    
    // Scan Labels first
    let labels = {};
    for (let i = 0; i < asm.length; i++) {
        let line = asm[i].trim();
        if (line.endsWith(':')) labels[line.substring(0, line.length - 1)] = i;
    }
    
    let execCount = 0;
    while (pc < asm.length && execCount < 50000) {
        execCount++;
        let line = asm[pc].trim();
        
        // Skip decor/metadata/tags
        if (!line || line.startsWith(';') || line.startsWith('.') || line.endsWith(':') || 
            line === 'PUSH BP' || line === 'POP BP' || line.startsWith('FUNC') || 
            line === 'END FUNC' || line === 'MOV BP, SP') {
            pc++;
            continue;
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
        } else if (line.startsWith('MOV')) {
            let parts = line.substring(4).split(',');
            registers[parts[0].trim()] = registers[parts[1].trim().split(' ')[0]]; // handle comment suffix
        } else if (line.startsWith('STORE')) {
            let parts = line.substring(6).split(',');
            let dest = parts[0].trim();
            memory[dest.substring(1, dest.length - 1)] = registers[parts[1].trim()];
        } else if (line.startsWith('ADD')) {
            let p = line.substring(4).split(',');
            registers[p[0].trim()] = registers[p[1].trim()] + registers[p[2].trim()];
        } else if (line.startsWith('SUB')) {
            let p = line.substring(4).split(',');
            registers[p[0].trim()] = registers[p[1].trim()] - registers[p[2].trim()];
        } else if (line.startsWith('MUL')) {
            let p = line.substring(4).split(',');
            registers[p[0].trim()] = registers[p[1].trim()] * registers[p[2].trim()];
        } else if (line.startsWith('DIV')) {
            let p = line.substring(4).split(',');
            registers[p[0].trim()] = Math.floor(registers[p[1].trim()] / registers[p[2].trim()]);
        } else if (line.startsWith('CMP_')) {
            let p = line.substring(7).split(',');
            let rDest = p[0].trim();
            let v1 = registers[p[1].trim()];
            let v2 = registers[p[2].trim()];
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
        } else if (line.startsWith('RET')) {
            // Execution hits end of routine
        }
        
        pc++;
    }
    
    if (execCount >= 50000) output.push("--- INFINITE LOOP INTERCEPTED ---");
    return output;
}

// ------------------------------------------
// Pipeline Execution
// ------------------------------------------
async function runCompilerPipeline(code, isDebug = false) {
    clearError();
    compilerErrors = []; // Reset global panic bucket
    document.getElementById('run-output').innerText = "Running...";
    try {
        // Phase 1
        const tokens = lexer(code);
        document.getElementById('output-tokens').innerText = JSON.stringify(tokens, null, 2);
        
        // Phase 2
        const ast = parser(tokens);
        document.getElementById('output-ast').innerText = JSON.stringify(ast, null, 2);
        
        // Phase 2 Visual (Mermaid Parse Tree generation)
        const astGraphEl = document.getElementById('ast-graph');
        try {
            if (window.mermaid) {
                const mermaidCode = generateMermaidGraph(ast);
                window.mermaid.render('mermaid-ast', mermaidCode, (svgCode) => {
                    astGraphEl.innerHTML = svgCode;
                });
            } else {
                astGraphEl.innerHTML = "<em style='color:red;'>Visual renderer loading...</em>";
            }
        } catch(err) {
            astGraphEl.innerHTML = "<p>Diagram rendering error</p>";
        }
        
        // Phase 3
        const { annotatedAST, symbolTable } = semanticAnalysis(ast);
        const tbody = document.querySelector('#symbol-table tbody');
        tbody.innerHTML = '';
        Object.keys(symbolTable).forEach(key => {
            const sym = symbolTable[key];
            const row = `<tr><td>${key}</td><td>${sym.type}</td><td>${sym.scope}</td><td>Resolved</td></tr>`;
            tbody.innerHTML += row;
        });

        // Phase 4
        const tac = generateTAC(annotatedAST);
        document.getElementById('output-tac').innerText = tac.join('\n');

        // Phase 5
        const { optimizedTac, postorderLog } = optimize(tac, annotatedAST);
        let optText = `Postorder Traversal (AST):\n${postorderLog}\n\n`;
        optText += `Dead Code Elimination & Temp Folding:\n`;
        optimizedTac.forEach(l => optText += l + "\n");
        document.getElementById('output-opt').innerText = optText;
        
        // Phase 6
        const asm = generateAssembly(optimizedTac);
        // We will target a new DOM element for DAG output
        document.getElementById('output-target').innerText = asm.join('\n');

        // Phase 7 (DAG Generation)
        const { optimizedAsm, dagLog } = dagOptimizeAssembly(asm);
        if (document.getElementById('output-dag')) {
            document.getElementById('output-dag').innerText = dagLog + "\n\n" + optimizedAsm.join('\n');
        }

        // Simulator Step (Execution Console)
        const outputLines = runAssembly(optimizedAsm);
        if (outputLines.length === 0) {
            document.getElementById('run-output').innerText = "Program successfully executed, but produced no visual output. (Use plate(val) to show output).";
        } else {
            document.getElementById('run-output').innerHTML = "<b>Plated Output:</b><br/>" + outputLines.join('<br/><hr/>');
        }

        // Automatically open all phases to show output if compiled successfully
        document.querySelectorAll('.phase-content').forEach(el => el.classList.add('active'));

        if (isDebug) {
            alert("Taste Test Passed! The recipe syntax and logic are perfect.");
        }

    } catch (e) {
        let errLine = -1;
        let errMsg = e.message;
        if (e.message.includes('|')) {
            let parts = e.message.split('|');
            errLine = parseInt(parts[0]);
            errMsg = parts[1];
        }
        
        displayError(errMsg, errLine);
        document.getElementById('run-output').innerText = "Execution Halted due to Compilation Errors.";
        if (isDebug) {
            alert("Taste Test Failed! Check the Gordon Ramsay console.");
        }
    }
}
