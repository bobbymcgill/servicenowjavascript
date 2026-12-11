function runFixScript() {
    var fix = new GlideRecord('sys_script_fix');

    if (fix.get('YOUR_FIX_SCRIPT_SYS_ID')) {
        var evaluator = new GlideScopedEvaluator();
        evaluator.evaluateScript(fix, 'script');
    } else {
        gs.error('Fix Script not found');
    }
}

var so = new ScheduleOnce();
so.script = '(' + runFixScript.toString() + ')();';
so.schedule();
