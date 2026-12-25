declare const SteamClient: {
  Apps: {
    ClearCustomArtworkForApp(appId: number, assetType: any): Promise<void>;
    SetCustomArtworkForApp(appId: number, base64: string, imageType: "jpg" | "png", assetType: any): Promise<void>;
  };
};

interface Window {
  appStore?: {
    GetAppOverviewByAppID?: (appId: number) => any;
    GetAppOverviewByGameID?: (appId: number) => any;
  };
}
