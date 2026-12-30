package app.knowledgearchive.personal;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Parses only the two production URL forms. Ownership and login remain with Google. */
final class WebAppUrl {
    private static final String ORIGIN = "https://script.google.com";
    private static final String SPACE = "[\\s\\p{Zs}]*";
    private static final Pattern ADDRESS = Pattern.compile(
            SPACE + "([a-zA-Z]+://[a-zA-Z.]+)(?:/macros|/a/macros/([a-zA-Z0-9.-]{3,253}))"
                    + "/s/([a-zA-Z0-9_-]{20,256})/exec/?" + SPACE);
    private static final Pattern DOMAIN = Pattern.compile(
            "(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]");

    private WebAppUrl() {}

    /** Returns a canonical browser URL, or null for invalid or incomplete input. */
    static String normalize(String raw) {
        if (raw == null || raw.length() > 1024) return null;
        Matcher match = ADDRESS.matcher(raw);
        if (!match.matches() || !ORIGIN.equalsIgnoreCase(match.group(1))) return null;

        String path = "/macros";
        String domain = match.group(2);
        if (domain != null) {
            domain = domain.toLowerCase(Locale.ROOT);
            if (!DOMAIN.matcher(domain).matches()) return null;
            path = "/a/macros/" + domain;
        }
        // Keep the case-sensitive deployment ID, never forward the raw input or extra parameters.
        return ORIGIN + path + "/s/" + match.group(3) + "/exec";
    }
}
