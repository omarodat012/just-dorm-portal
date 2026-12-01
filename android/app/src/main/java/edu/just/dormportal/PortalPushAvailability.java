package edu.just.dormportal;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PortalPushAvailability")
public class PortalPushAvailability extends Plugin {
    @PluginMethod
    public void check(PluginCall call) {
        // The Google Services Gradle plugin creates this resource from google-services.json.
        int appId = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        call.resolve(new JSObject().put("configured", appId != 0));
    }
}

