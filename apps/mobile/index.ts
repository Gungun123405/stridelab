// The background location task must be registered before the router starts, because
// Android can launch this app's JavaScript without showing any screen.
import "./src/recording/locationTask";
import "expo-router/entry";
