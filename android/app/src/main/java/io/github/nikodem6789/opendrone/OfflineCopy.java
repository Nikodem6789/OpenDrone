package io.github.nikodem6789.opendrone;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** The copy of the game that is played without internet: one HTML file, downloaded from the site. */
final class OfflineCopy {
    private static final int LARGEST = 30_000_000;
    private final Context app;
    private final File file, part;
    private final SharedPreferences prefs;

    OfflineCopy(Context context) {
        app = context.getApplicationContext();
        file = new File(app.getFilesDir(), "offline.html");
        part = new File(app.getFilesDir(), "offline.part");
        prefs = app.getSharedPreferences("offline", Context.MODE_PRIVATE);
    }

    /** The downloaded copy, or the one that came with the app if that is newer or the only one. */
    InputStream open() throws IOException {
        return downloaded() ? new FileInputStream(file) : app.getAssets().open("offline.html");
    }

    private boolean downloaded() {
        try {
            return file.exists() && file.lastModified() > app.getPackageManager().getPackageInfo(app.getPackageName(), 0).lastUpdateTime;
        } catch (Exception e) {
            return file.exists();
        }
    }

    /** Downloads the newest copy if it changed. Slow, so not for the main thread. True if there is a new one. */
    boolean update(String address) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            String tag = prefs.getString("etag", null);
            if (tag != null && downloaded()) c.setRequestProperty("If-None-Match", tag);
            if (c.getResponseCode() != HttpURLConnection.HTTP_OK) return false;
            byte[] page = read(c.getInputStream());
            if (!complete(page)) return false;
            // Written next to the old copy first, so a lost connection or an empty battery never leaves half a game.
            try (FileOutputStream out = new FileOutputStream(part)) {
                out.write(page);
                out.getFD().sync();
            }
            if (!part.renameTo(file)) return false;
            prefs.edit().putString("etag", c.getHeaderField("ETag")).apply();
            return true;
        } finally {
            c.disconnect();
        }
    }

    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(1 << 20);
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) {
            out.write(b, 0, n);
            if (out.size() > LARGEST) throw new IOException("Too large");
        }
        return out.toByteArray();
    }

    /** Refuses Wi-Fi sign-in pages, error pages and downloads that were cut off. */
    static boolean complete(byte[] page) {
        if (page.length < 300_000) return false;
        String start = new String(page, 0, 4000, StandardCharsets.UTF_8), end = new String(page, page.length - 200, 200, StandardCharsets.UTF_8);
        return start.contains("OpenDrone") && end.trim().endsWith("</html>");
    }
}
