import type { UserType } from "../types";
import { isSessionRequest, jwtExpiryMs, sessionAction } from "./session";

// const apiBaseUrl = import.meta.env.VITE_APP_API_BASE_URL;
const env = import.meta.env;

/**
 * Get the configured base path from the Go server's injection, or "/" for dev.
 * In production, Go injects: window.__GS_BASE_PATH__ = "/gatesentry"
 * In dev (vite), it's undefined → default to ""
 */
function getBasePath(): string {
  const bp = (window as any).__GS_BASE_PATH__ || "";
  // Normalize: strip trailing slash, but "" stays ""
  if (bp === "/") return "";
  return bp;
}

let fetchPatched = false;
let onSessionUnauthorized: () => void = () => {};

class AppAPI {
  baseURL: string;
  headers: Record<string, string>;
  onUnauthorizedcallMe: () => void;
  loggedIn: boolean;
  jwtToken: string;
  private sessionTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const jwt = localStorage.getItem("jwt");
    const basePath = getBasePath();
    this.baseURL = basePath + "/api";

    this.headers = {
      Authorization: `Bearer ${jwt}`,
    };
    this.onUnauthorizedcallMe = () => {
      // window.location.hash = "#/loggedOut";
    };
    this.installSessionWatch();
  }

  private installSessionWatch() {
    if (typeof window === "undefined") return;
    const check = () => {
      if (this.loggedIn) this.armSessionTimer();
    };
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") check();
    });
    window.addEventListener("focus", check);
    if (fetchPatched) return;
    fetchPatched = true;
    const orig = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await orig(input, init);
      if (response.status === 401 && isSessionRequest(input)) {
        onSessionUnauthorized();
      }
      return response;
    };
  }

  private clearSessionTimer() {
    if (this.sessionTimer !== undefined) {
      clearTimeout(this.sessionTimer);
      this.sessionTimer = undefined;
    }
  }

  // Leave the dashboard at exp. A new login stores a new token and arms again.
  armSessionTimer() {
    this.clearSessionTimer();
    const token = this.jwtToken || localStorage.getItem("jwt");
    if (sessionAction(token, Date.now()) === "logout") {
      this.onUnauthorizedcallMe();
      return;
    }
    const exp = jwtExpiryMs(token);
    if (exp == null) return;
    const delay = Math.min(exp - Date.now(), 2_147_483_647);
    this.sessionTimer = setTimeout(() => this.armSessionTimer(), delay);
  }

  verifyToken(): Promise<boolean> {
    return this.doCallRaw("/auth/verify").then((response) => {
      if (response.status === 200) {
        this.jwtToken = localStorage.getItem("jwt") || "";
        this.setLoggedIn(this.jwtToken);
        return true;
      }
      this.setLoggedOut();
      return false;
    });
  }

  setLoggedIn(jwtToken: string) {
    this.jwtToken = jwtToken;
    this.loggedIn = true;
    this.armSessionTimer();
  }

  setLoggedOut() {
    this.clearSessionTimer();
    localStorage.removeItem("jwt");
    this.jwtToken = "";
    this.loggedIn = false;
  }

  onUnauthorized(callMe: () => void) {
    this.onUnauthorizedcallMe = callMe;
    onSessionUnauthorized = callMe;
  }

  setHeaders(headers: Record<string, string>) {
    this.headers = headers;
  }

  getHeaders(): Record<string, string> {
    const jwt = localStorage.getItem("jwt");
    this.headers.Authorization = `Bearer ${jwt}`;
    return this.headers;
  }

  getSetting(settingName): Promise<any> {

    return new Promise(async (resolve, reject) => {
      const url = "/settings/" + settingName;

      this.doCall(url).then(function (json) {
        resolve(json);
      })
        .catch(function (err) {
          reject(err);
        });

    });

  }

  deleteUser(username: string): Promise<any> {
    return new Promise(async (resolve, reject) => {
      const url = "/users/" + username;

      this.doCall(url, "delete").then(function (json) {
        resolve(json);
      })
        .catch(function (err) {
          reject(err);
        });

    });
  }

  getUsers(): Promise<any> {
    return new Promise(async (resolve, reject) => {
      const url = "/users";

      this.doCall(url).then(function (json) {
        resolve(json);
      })
        .catch(function (err) {
          reject(err);
        });

    });
  }

  createUser(userData: UserType): Promise<any> {
    return new Promise(async (resolve, reject) => {
      const url = "/users";

      this.doCall(url, "post", userData).then(function (json) {
        resolve(json);
      })
        .catch(function (err) {
          reject(err);
        });

    });
  }

  updateUser(user: UserType): Promise<any> {
    return new Promise(async (resolve, reject) => {
      const url = "/users";

      this.doCall(url, "put", user).then(function (json) {
        resolve(json);
      })
        .catch(function (err) {
          reject(err);
        });

    });
  }

  setSetting(settingName, settingValue, mapper?: (data: any) => any): Promise<any> {

    return new Promise(async (resolve, reject) => {
      const url = "/settings/" + settingName;
      var datatosend = mapper ? mapper(settingValue) : {
        key: settingName,
        value: settingValue,
      };
      this.doCall(url, "post", datatosend).then(function (json) {
        resolve(true);
      })
        .catch(function (err) {
          reject(err);
        });

    });

  }


  doCallRaw(
    endpoint = "/",
    method = "get",
    dataTosend = {},
  ): Promise<Response> {
    const that = this;
    const additionalHeaders = {
      method: method,
      headers: this.getHeaders(),
    };
    if (method === "post") {
      // @ts-ignore
      additionalHeaders.body = JSON.stringify(dataTosend);
    }
    const p = new Promise<Response>((resolve, reject) => {
      fetch(that.baseURL + endpoint, additionalHeaders)
        .then((response) => {
          resolve(response);
        })
        .catch((err) => {
          reject(err);
        });
    });
    return p;
  }

  async doCall(endpoint = "/", method = "get", dataTosend = {}, extraHeaders = {}): Promise<any> {
    const that = this;
    const additionalHeaders = {
      method: method,
      headers: this.getHeaders(),
      ...extraHeaders
    };
    if (method === "post" || method === "put") {
      // @ts-ignore
      additionalHeaders.body = JSON.stringify(dataTosend);
    }
    try {
      const response = await fetch(that.baseURL + endpoint, additionalHeaders);
      if (response.status === 401) {
        that.onUnauthorizedcallMe();
      } else if (response.status === 200) {
        const json = await response.json();
        return json;
      }
    } catch (err) {
      console.error("Gatesentry API error : [Path " + endpoint + "] [Method " + method + "]", err);
      throw err;
    }
  }
}

export default AppAPI;
