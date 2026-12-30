package app.knowledgearchive.personal;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;

/** Personal launcher. Only a URL confirmed in this activity can become the saved destination. */
public final class LibraryActivity extends Activity {
    private static final String KEY = "web_app";
    private static final String CHOOSE = "app.knowledgearchive.personal.CHOOSE";
    private static final String HELP = "app.knowledgearchive.personal.HELP";
    private static final String EDIT = "app.knowledgearchive.personal.EDIT";
    private static final String GUIDE = "https://github.com/pgandjared/KnowledgeArchive#readme";
    private SharedPreferences prefs;
    private EditText address;
    private TextView error;
    private AlertDialog dialog;
    private boolean editing;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("library", MODE_PRIVATE);
        setContentView(R.layout.library);
        Configuration config = getResources().getConfiguration();
        if (config.screenWidthDp > 520) {
            View content = findViewById(R.id.content);
            ViewGroup.LayoutParams params = content.getLayoutParams();
            params.width = Math.round(520 * getResources().getDisplayMetrics().density);
            content.setLayoutParams(params);
        }
        address = findViewById(R.id.address);
        error = findViewById(R.id.error);
        address.setOnEditorActionListener((v, id, event) -> {
            if (id != EditorInfo.IME_ACTION_DONE) return false;
            saveAddress();
            return true;
        });
        findViewById(R.id.save).setOnClickListener(v -> saveAddress());
        findViewById(R.id.open).setOnClickListener(v -> open(false));
        findViewById(R.id.edit).setOnClickListener(v -> render(true));
        findViewById(R.id.cancel).setOnClickListener(v -> render(false));
        findViewById(R.id.forget).setOnClickListener(v -> confirmForget());
        findViewById(R.id.help).setOnClickListener(v -> showGuide(true));
        findViewById(R.id.guide).setOnClickListener(v -> {
            if (!launch(view(GUIDE))) toast(R.string.unavailable);
        });

        // Rotation, dark-mode changes and returning from the browser must not reopen a tab.
        if (saved == null) route(getIntent());
        else render(saved.getBoolean("editing"));
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        out.putBoolean("editing", editing);
        super.onSaveInstanceState(out);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (dialog != null) dialog.dismiss();
        setIntent(intent);
        route(intent);
    }

    private String savedAddress() {
        return WebAppUrl.normalize(prefs.getString(KEY, null));
    }

    private void route(Intent intent) {
        // Ignore all incoming data, flags and extras. A shortcut cannot set or erase the URL.
        String action = intent.getAction();
        boolean connected = savedAddress() != null;
        render(!connected || EDIT.equals(action));
        if (HELP.equals(action)) showGuide(true);
        else if (connected && (Intent.ACTION_MAIN.equals(action) || CHOOSE.equals(action))) {
            open(CHOOSE.equals(action));
        }
    }

    private void render(boolean edit) {
        String url = savedAddress();
        editing = edit || url == null;
        error.setVisibility(View.GONE);
        findViewById(R.id.form).setVisibility(editing ? View.VISIBLE : View.GONE);
        findViewById(R.id.connected).setVisibility(editing ? View.GONE : View.VISIBLE);
        findViewById(R.id.cancel).setVisibility(url == null ? View.GONE : View.VISIBLE);
        TextView title = findViewById(R.id.title);
        title.setText(!editing ? R.string.saved : url == null ? R.string.connect : R.string.change);
        if (editing) {
            address.setText(url == null ? "" : url);
            address.setSelectAllOnFocus(true);
        } else {
            getSystemService(InputMethodManager.class).hideSoftInputFromWindow(address.getWindowToken(), 0);
            address.setText("");
            TextView destination = findViewById(R.id.destination);
            String id = url.substring(0, url.length() - "/exec".length());
            destination.setText(getString(R.string.destination, id.substring(id.length() - 6)));
        }
    }

    private void saveAddress() {
        String raw = address.getText().toString();
        String url = WebAppUrl.normalize(raw);
        if (url == null) {
            address.requestFocus();
            error.setText(raw.trim().isEmpty() ? R.string.required : R.string.invalid);
            error.setVisibility(View.VISIBLE);
            return;
        }
        prefs.edit().putString(KEY, url).apply();
        render(false);
        open(false);
    }

    private void confirmForget() {
        dialog = new AlertDialog.Builder(this)
                .setTitle(R.string.forget_title)
                .setMessage(R.string.forget_text)
                .setPositiveButton(R.string.forget, (d, i) -> {
                    prefs.edit().remove(KEY).apply();
                    render(true);
                })
                .setNegativeButton(android.R.string.cancel, null).show();
    }

    private Intent view(String url) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE);
    }

    private void open(boolean pickBrowser) {
        String url = savedAddress();
        if (url == null) { render(true); return; }
        Intent request = view(url);
        if (pickBrowser) {
            request = Intent.createChooser(request, getText(R.string.choose_browser));
        } else {
            Bundle options = new Bundle();
            options.putBinder("android.support.customtabs.extra.SESSION", null);
            options.putInt("android.support.customtabs.extra.TOOLBAR_COLOR", getColor(R.color.forest));
            options.putInt("android.support.customtabs.extra.TITLE_VISIBILITY", 1);
            options.putInt("androidx.browser.customtabs.extra.SHARE_STATE", 2);
            request.putExtras(options);
        }
        // Leave the local settings screen underneath the browser, including on Android 6.
        if (!launch(request) && (pickBrowser || !launch(view(url)))) showGuide(false);
    }

    private boolean launch(Intent request) {
        try {
            startActivity(request);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }

    private void showGuide(boolean help) {
        AlertDialog.Builder builder = new AlertDialog.Builder(this)
                .setTitle(help ? R.string.help : R.string.unavailable)
                .setMessage(help ? R.string.help_text : R.string.unavailable_text)
                .setNegativeButton(R.string.close, null);
        if (savedAddress() != null) {
            builder.setPositiveButton(help ? R.string.choose_browser : R.string.retry, (d, i) -> open(help));
            builder.setNeutralButton(R.string.copy_url, (d, i) -> {
                String url = savedAddress();
                if (url == null) return;
                ClipboardManager clipboard = getSystemService(ClipboardManager.class);
                clipboard.setPrimaryClip(ClipData.newPlainText(getText(R.string.app_name), url));
                if (Build.VERSION.SDK_INT < 33) toast(R.string.copied);
            });
        }
        dialog = builder.show();
    }

    private void toast(int message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    @Override protected void onDestroy() {
        if (dialog != null) dialog.dismiss();
        super.onDestroy();
    }
}
