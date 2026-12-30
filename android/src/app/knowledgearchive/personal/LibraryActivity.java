package app.knowledgearchive.personal;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.Toast;

/** Personal launcher. Google sign-in and browsing always stay in the user's browser. */
public final class LibraryActivity extends Activity {
    private static final String LIBRARY =
            "https://script.google.com/macros/s/" + Deployment.ID + "/exec";
    private static final String CHOOSE = "app.knowledgearchive.personal.CHOOSE";
    private static final String HELP = "app.knowledgearchive.personal.HELP";
    private AlertDialog dialog;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved != null && saved.containsKey("help")) showGuide(saved.getBoolean("help"));
        else route(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (dialog != null) dialog.dismiss();
        route(intent);
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        if (dialog != null && dialog.isShowing()) out.putBoolean("help", HELP.equals(getIntent().getAction()));
        super.onSaveInstanceState(out);
    }

    private void route(Intent intent) {
        String action = intent.getAction();
        if (HELP.equals(action)) showGuide(true);
        else open(CHOOSE.equals(action));
    }

    private Intent viewLibrary() {
        // Never accept an address, grant, or extra from the incoming intent.
        return new Intent(Intent.ACTION_VIEW, Uri.parse(LIBRARY)).addCategory(Intent.CATEGORY_BROWSABLE);
    }

    private void open(boolean pickBrowser) {
        Intent request = viewLibrary();
        if (pickBrowser) {
            request = Intent.createChooser(request, getText(R.string.choose_browser));
        } else {
            // AndroidX Custom Tabs intent protocol. Ordinary browsers ignore unsupported extras.
            Bundle options = new Bundle();
            options.putBinder("android.support.customtabs.extra.SESSION", null);
            options.putInt("android.support.customtabs.extra.TOOLBAR_COLOR", getColor(R.color.forest));
            options.putInt("android.support.customtabs.extra.TITLE_VISIBILITY", 1);
            options.putInt("androidx.browser.customtabs.extra.SHARE_STATE", 2);
            request.putExtras(options);
        }
        if (launch(request) || (!pickBrowser && launch(viewLibrary()))) finish();
        else showGuide(false);
    }

    private boolean launch(Intent intent) {
        try {
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }

    private void showGuide(boolean help) {
        dialog = new AlertDialog.Builder(this)
                .setTitle(help ? R.string.help : R.string.unavailable)
                .setMessage(help ? R.string.help_text : R.string.unavailable_text)
                .setPositiveButton(help ? R.string.choose_browser : R.string.retry, (d, i) -> open(help))
                .setNeutralButton(R.string.copy_url, (d, i) -> {
                    ClipboardManager clipboard = getSystemService(ClipboardManager.class);
                    clipboard.setPrimaryClip(ClipData.newPlainText(getText(R.string.app_name), LIBRARY));
                    if (Build.VERSION.SDK_INT < 33) Toast.makeText(this, R.string.copied, Toast.LENGTH_SHORT).show();
                    finish();
                })
                .setNegativeButton(R.string.close, (d, i) -> finish())
                .setOnCancelListener(d -> finish())
                .show();
    }

    @Override protected void onDestroy() {
        if (dialog != null) dialog.dismiss();
        super.onDestroy();
    }
}
