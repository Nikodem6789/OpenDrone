package io.github.nikodem6789.opendrone;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.OutputStream;
import java.util.function.Consumer;

/** Receives photos and videos from the game's album in pieces and puts them in the phone's gallery. */
final class Saver {
    private final ContentResolver files;
    private final Consumer<String> say;
    private Uri target;
    private OutputStream out;

    Saver(Context context, Consumer<String> say) {
        files = context.getContentResolver();
        this.say = say;
    }

    /** Run in the page: reads the file behind a blob address and hands it over piece by piece. */
    static String script(String blob) {
        return "(async()=>{const u=" + org.json.JSONObject.quote(blob) + ",a=[...document.querySelectorAll('a[download]')].find(e=>e.href===u);"
            + "try{const b=await(await fetch(u)).blob(),n=786432;if(!AndroidSaver.start(a?a.download:'opendrone',b.type))return;"
            + "for(let i=0;i<b.size;i+=n){const s=await new Promise((y,x)=>{const r=new FileReader();r.onload=()=>y(r.result);r.onerror=x;r.readAsDataURL(b.slice(i,i+n))});"
            + "if(!AndroidSaver.add(s.slice(s.indexOf(',')+1)))return}AndroidSaver.finish()}catch(e){AndroidSaver.fail()}})()";
    }

    @JavascriptInterface
    public synchronized boolean start(String name, String type) {
        if (out != null) fail();
        boolean video = type.startsWith("video/");
        if (!video && !type.startsWith("image/")) return false;
        int extra = type.indexOf(';');
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[^A-Za-z0-9._-]", "_"));
        v.put(MediaStore.MediaColumns.MIME_TYPE, extra > 0 ? type.substring(0, extra) : type);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, (video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/OpenDrone");
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        try {
            target = files.insert(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            out = files.openOutputStream(target);
            return true;
        } catch (Exception e) {
            fail();
            return false;
        }
    }

    @JavascriptInterface
    public synchronized boolean add(String piece) {
        try {
            out.write(Base64.decode(piece, Base64.DEFAULT));
            return true;
        } catch (Exception e) {
            fail();
            return false;
        }
    }

    @JavascriptInterface
    public synchronized void finish() {
        try {
            out.close();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            files.update(target, v, null, null);
            out = null;
            target = null;
            say.accept("Saved to your gallery");
        } catch (Exception e) {
            fail();
        }
    }

    @JavascriptInterface
    public synchronized void fail() {
        try { if (out != null) out.close(); } catch (Exception ignored) { }
        try { if (target != null) files.delete(target, null, null); } catch (Exception ignored) { }
        out = null;
        target = null;
        say.accept("Could not save it. Is the phone full?");
    }
}
