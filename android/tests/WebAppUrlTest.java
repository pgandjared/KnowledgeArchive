package app.knowledgearchive.personal;

import java.util.Collections;

/** Offline, dependency-free tests. All deployment IDs are synthetic. */
public final class WebAppUrlTest {
    private static final String HOST = "https://script.google.com";
    private static final String ID = "Demo_Deployment-Id0123456";
    private static final String PATH = "/macros/s/" + ID + "/exec";
    private static final String URL = HOST + PATH;
    private static int checks;

    private static String workspace(String domain) {
        return HOST + "/a/macros/" + domain + "/s/" + ID + "/exec";
    }

    private static void check(String input, String expected) {
        String actual = WebAppUrl.normalize(input);
        if (expected == null ? actual != null : !expected.equals(actual)) {
            throw new AssertionError("Unexpected normalization for case " + (checks + 1));
        }
        checks++;
    }

    public static void main(String[] args) {
        check(URL, URL);
        check(" \r\nHTTPS://SCRIPT.Google.COM" + PATH + "/\t\u3000", URL);
        check(workspace("My-School.Example.ORG") + "/", workspace("my-school.example.org"));
        check(workspace("example.org"), workspace("example.org"));
        check(workspace("xn--fiqs8s.example"), workspace("xn--fiqs8s.example"));
        for (int n : new int[]{19, 20, 256, 257}) {
            String value = URL.replace(ID, String.join("", Collections.nCopies(n, "X")));
            check(value, n == 20 || n == 256 ? value : null);
        }
        for (String input : new String[]{
                null, "", "  ", ID, HOST, PATH, "http://script.google.com" + PATH,
                "//script.google.com" + PATH, "javascript:alert(0)", "intent:" + URL,
                "https://example.org@script.google.com" + PATH, HOST + "@example.org" + PATH,
                HOST + ":443" + PATH, HOST + ":" + PATH, HOST + ".example.org" + PATH,
                HOST + "." + PATH, HOST + "\\@example.org" + PATH,
                "https://\u017fcript.google.com" + PATH, "https://script\u3002google.com" + PATH,
                "https://script.googleusercontent.com" + PATH, "https://script%2Egoogle.com" + PATH,
                URL + "?", URL + "#", URL + "?authuser=0", URL + "#fragment",
                URL + "?url=https://example.org", URL + "/more", URL + "//", URL + "/..",
                URL.replace("/exec", "/dev"), URL.replace("/exec", "/EXEC"),
                URL.replace(ID, ""), URL.replace(ID, ID + "%2F"), URL.replace(ID, ID + "."),
                URL.replace(ID, ID + "\n"), URL.replace(ID, ID + "\u200b"),
                URL.replace(ID, ID + "\u202e"), URL.replace("/s/", "/u/0/s/"),
                URL + "\0", URL + "\n" + URL, "https://example.org/" + URL,
                String.join("", Collections.nCopies(1025, " ")) + URL
        }) check(input, null);
        for (String domain : new String[]{
                "", ".", "local", "127.0.0.1", ".example.com", "example.com.", "foo..com",
                "-abc.com", "abc-.org", "foo_bar.org", "a/b.com", "user@example.org",
                "example.org:443", "example%2eorg", "foo.23", "foo.a-",
                String.join("", Collections.nCopies(64, "a")) + ".org"
        }) check(workspace(domain), null);
        System.out.println("WebAppUrl: " + checks + " checks passed");
    }
}
