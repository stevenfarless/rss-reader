import firebase from "firebase/compat/app";
import "firebase/compat/auth";
import "firebase/compat/firestore";

// The application uses the Firebase compat API throughout its sync layer.
// Expose the bundled SDK under the same global used by the previous CDN build.
window.firebase = firebase;
