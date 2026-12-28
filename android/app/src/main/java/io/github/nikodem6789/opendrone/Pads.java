package io.github.nikodem6789.opendrone;

import android.content.Context;
import android.hardware.input.InputManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.SparseArray;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.webkit.JavascriptInterface;
import java.util.List;
import java.util.TreeSet;
import org.json.JSONObject;

/**
 * Game controllers and RC transmitters. The browser part of Android knows common gamepads only and leaves out the extra axes of a transmitter,
 * so the app reads them itself and the game asks for them once per picture. A controller counts as connected once it has been touched.
 */
final class Pads implements InputManager.InputDeviceListener {
    private static final class Pad {
        final InputDevice device;
        final String name;
        final int[] axes;
        final float[] at;
        final TreeSet<Integer> keys = new TreeSet<>();

        Pad(InputDevice device) {
            this.device = device;
            name = JSONObject.quote(device.getName());
            List<InputDevice.MotionRange> all = device.getMotionRanges();
            axes = all.stream().filter(r -> r.isFromSource(InputDevice.SOURCE_JOYSTICK)).mapToInt(InputDevice.MotionRange::getAxis).distinct().toArray();
            at = new float[axes.length];
        }
    }

    private final InputManager manager;
    private final Vibrator phone;
    private final SparseArray<Pad> pads = new SparseArray<>();
    private int last = -1;

    Pads(Context context) {
        manager = context.getSystemService(InputManager.class);
        phone = context.getSystemService(Vibrator.class);
        manager.registerInputDeviceListener(this, null);
    }

    void close() {
        manager.unregisterInputDeviceListener(this);
    }

    /** Lets go of everything, because the app does not hear about it while another one is in front. */
    synchronized void release() {
        for (int i = 0; i < pads.size(); i++) {
            Pad p = pads.valueAt(i);
            p.keys.clear();
            java.util.Arrays.fill(p.at, 0);
        }
    }

    private static boolean is(InputDevice d) {
        return d != null && !d.isVirtual() && (d.supportsSource(InputDevice.SOURCE_JOYSTICK) || d.supportsSource(InputDevice.SOURCE_GAMEPAD));
    }

    private Pad of(InputDevice d) {
        Pad p = pads.get(d.getId());
        if (p == null) pads.put(d.getId(), p = new Pad(d));
        last = d.getId();
        return p;
    }

    synchronized boolean moved(MotionEvent e) {
        if (!e.isFromSource(InputDevice.SOURCE_JOYSTICK) || e.getActionMasked() != MotionEvent.ACTION_MOVE || !is(e.getDevice())) return false;
        Pad p = of(e.getDevice());
        for (int i = 0; i < p.axes.length; i++) p.at[i] = e.getAxisValue(p.axes[i]);
        return true;
    }

    synchronized boolean pressed(KeyEvent e) {
        int k = e.getKeyCode();
        boolean arrow = k >= KeyEvent.KEYCODE_DPAD_UP && k <= KeyEvent.KEYCODE_DPAD_CENTER;
        if (!is(e.getDevice()) || !(KeyEvent.isGamepadButton(k) || arrow || k == KeyEvent.KEYCODE_BACK)) return false;
        Pad p = of(e.getDevice());
        if (e.getAction() == KeyEvent.ACTION_DOWN) p.keys.add(k);
        else p.keys.remove(k);
        return true;
    }

    /** What every controller is doing now, as JSON: name, axes by Android's number, keys that are down. */
    @JavascriptInterface
    public synchronized String read() {
        if (pads.size() == 0) return "[]";
        StringBuilder s = new StringBuilder("[");
        for (int i = 0; i < pads.size(); i++) {
            Pad p = pads.valueAt(i);
            s.append(i > 0 ? "," : "").append("{\"id\":").append(p.name).append(",\"pad\":").append(p.device.supportsSource(InputDevice.SOURCE_GAMEPAD)).append(",\"axes\":{");
            for (int j = 0; j < p.axes.length; j++) s.append(j > 0 ? ",\"" : "\"").append(p.axes[j]).append("\":").append(Float.isFinite(p.at[j]) ? p.at[j] : 0);
            s.append("},\"keys\":").append(p.keys).append('}');
        }
        return s.append(']').toString();
    }

    /** Shakes the controller, or the phone when the controller cannot, as with grips around a phone. */
    @JavascriptInterface
    public synchronized void shake(double strong, int ms) {
        Pad p = pads.get(last);
        Vibrator v = p == null ? phone : p.device.getVibrator();
        if (v == null || !v.hasVibrator()) v = phone;
        if (v == null || !v.hasVibrator() || ms <= 0) return;
        v.vibrate(VibrationEffect.createOneShot(Math.min(ms, 2000), v.hasAmplitudeControl() ? (int) Math.max(1, Math.min(255, strong * 255)) : VibrationEffect.DEFAULT_AMPLITUDE));
    }

    @Override
    public void onInputDeviceAdded(int id) { }

    @Override
    public synchronized void onInputDeviceChanged(int id) {
        pads.remove(id);
    }

    @Override
    public synchronized void onInputDeviceRemoved(int id) {
        pads.remove(id);
    }
}
