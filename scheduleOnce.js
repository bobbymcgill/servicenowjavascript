/*The GlideScopedEvaluator API is officially documented and evaluates a script within the application scope of its source record. 
Global

What to be aware of
- The job executes asynchronously.
- You do not need to duplicate the contents of the Fix Script.
- The Fix Script is retrieved when the scheduled job executes.
- The script body executes outside the normal Run Fix Script mechanism, so you should not assume that its native progress tracking, rollback functionality or execution history will be available.
*/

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
