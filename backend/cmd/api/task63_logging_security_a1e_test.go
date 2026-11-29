package main

import (
	"go/ast"
	"go/token"
	"testing"
)

func TestTask63A1e_APITerminalFailureLogIsBounded(t *testing.T) {
	f := mustParse(t, compositionFile)
	mainFn := findFuncDecl(f, "main")
	if mainFn == nil {
		t.Fatalf("%s must declare main", compositionFile)
	}
	var branch *ast.IfStmt
	for _, stmt := range mainFn.Body.List {
		candidate, ok := stmt.(*ast.IfStmt)
		if !ok {
			continue
		}
		init, ok := candidate.Init.(*ast.AssignStmt)
		if !ok || len(init.Rhs) != 1 {
			continue
		}
		call, ok := init.Rhs[0].(*ast.CallExpr)
		if !ok {
			continue
		}
		if id, ok := call.Fun.(*ast.Ident); ok && id.Name == "run" {
			branch = candidate
		}
	}
	if branch == nil {
		t.Fatal("main must contain the terminal run failure branch")
	}
	literal := func(e ast.Expr, kind token.Token, want string) bool {
		lit, ok := e.(*ast.BasicLit)
		return ok && lit.Kind == kind && lit.Value == want
	}

	// The only value derived from err is the classifier result.
	classified := 0
	for _, stmt := range branch.Body.List {
		assign, ok := stmt.(*ast.AssignStmt)
		if !ok || len(assign.Lhs) != 1 || len(assign.Rhs) != 1 {
			continue
		}
		lhs, ok := assign.Lhs[0].(*ast.Ident)
		call, okCall := assign.Rhs[0].(*ast.CallExpr)
		if !ok || !okCall || lhs.Name != "failure" {
			continue
		}
		if fn, ok := call.Fun.(*ast.Ident); ok && fn.Name == "classifyStartupFailure" && len(call.Args) == 1 {
			if arg, ok := call.Args[0].(*ast.Ident); ok && arg.Name == "err" {
				classified++
			}
		}
	}
	if classified != 1 {
		t.Fatalf("terminal branch must assign failure := classifyStartupFailure(err) exactly once, got %d", classified)
	}

	errors, exits := 0, 0
	ast.Inspect(branch.Body, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		switch {
		case isPkgSelector(call.Fun, "slog", "Error"):
			errors++
			// AWS S6: besides the literal message and code_class, the record may
			// carry only the bounded classifier fields (failure.class and
			// failure.reason from classifyStartupFailure), never the raw error.
			if len(call.Args) != 7 || !literal(call.Args[0], token.STRING, `"server failed"`) || !literal(call.Args[1], token.STRING, `"code_class"`) || !literal(call.Args[2], token.STRING, `"internal_error"`) ||
				!literal(call.Args[3], token.STRING, `"classification"`) || !isSelector(call.Args[4], "failure", "class") ||
				!literal(call.Args[5], token.STRING, `"reason"`) || !isSelector(call.Args[6], "failure", "reason") {
				t.Fatal("terminal slog.Error must be: server failed, code_class=internal_error, classification=failure.class, reason=failure.reason")
			}
		case isPkgSelector(call.Fun, "os", "Exit"):
			exits++
			if len(call.Args) != 1 || !literal(call.Args[0], token.INT, "1") {
				t.Fatal("terminal os.Exit must be exactly os.Exit(1)")
			}
		}
		return true
	})
	if errors != 1 || exits != 1 {
		t.Fatalf("terminal branch must have one slog.Error and one os.Exit(1), got %d and %d", errors, exits)
	}
}

// isSelector reports whether e is exactly the selector x.sel on an identifier.
func isSelector(e ast.Expr, x, sel string) bool {
	s, ok := e.(*ast.SelectorExpr)
	if !ok || s.Sel.Name != sel {
		return false
	}
	id, ok := s.X.(*ast.Ident)
	return ok && id.Name == x
}
