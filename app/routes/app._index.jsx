import { useState, useEffect } from "react";
import {
  useLoaderData,
  useActionData,
  useSubmit,
  useNavigation,
} from "react-router";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  InlineStack,
  Text,
  TextField,
  Select,
  Checkbox,
  Button,
  Banner,
  Box,
  Divider,
  Badge,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";

const DEFAULT_SETTINGS = {
  active: true,
  threshold: "50",
  currencySymbol: "$",
  initialMessage: "Free shipping on orders over {amount}!",
  progressMessage: "Add {amount} more to unlock FREE shipping!",
  unlockedMessage: "Congrats! You've unlocked FREE shipping!",
  showProgressBar: true,
  linkType: "custom",
  selectedProductHandle: "",
  linkUrl: "/collections/all",
  ctaText: "Shop now",
  openInNewTab: false,
  sticky: true,
  dismissible: true,
  bgColor: "#111827",
  textColor: "#ffffff",
  barFillColor: "#10b981",
  btnBgColor: "#ffffff",
  btnTextColor: "#111827",
  fontSize: "14",
};

const COLOR_PRESETS = [
  {
    name: "Midnight Emerald",
    bgColor: "#111827",
    textColor: "#ffffff",
    barFillColor: "#10b981",
    btnBgColor: "#ffffff",
    btnTextColor: "#111827",
  },
  {
    name: "Ocean Blue",
    bgColor: "#1e3a8a",
    textColor: "#ffffff",
    barFillColor: "#38bdf8",
    btnBgColor: "#eff6ff",
    btnTextColor: "#1e3a8a",
  },
  {
    name: "Warm Amber",
    bgColor: "#fef3c7",
    textColor: "#78350f",
    barFillColor: "#d97706",
    btnBgColor: "#78350f",
    btnTextColor: "#ffffff",
  },
  {
    name: "Clean White",
    bgColor: "#f9fafb",
    textColor: "#111827",
    barFillColor: "#111827",
    btnBgColor: "#111827",
    btnTextColor: "#ffffff",
  },
];

const COLOR_FIELDS = [
  { key: "bgColor", label: "Bar background" },
  { key: "textColor", label: "Text color" },
  { key: "barFillColor", label: "Progress bar fill" },
  { key: "btnBgColor", label: "Button background" },
  { key: "btnTextColor", label: "Button text" },
];

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);

  let savedSettings = { ...DEFAULT_SETTINGS };
  let products = [];

  try {
    const response = await admin.graphql(`
      #graphql
      query GetShippingGoalData {
        currentAppInstallation {
          id
          metafield(namespace: "shipping_goal_bar", key: "settings") {
            value
          }
        }
        products(first: 25, sortKey: UPDATED_AT, reverse: true) {
          edges {
            node {
              id
              title
              handle
              status
            }
          }
        }
      }
    `);

    const result = await response.json();
    const rawValue = result?.data?.currentAppInstallation?.metafield?.value;

    if (rawValue) {
      savedSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(rawValue) };
    }

    const edges = result?.data?.products?.edges || [];
    products = edges
      .map((edge) => edge.node)
      .filter((p) => p.status === "ACTIVE")
      .map((p) => ({
        label: p.title,
        value: p.handle,
      }));
  } catch (error) {
    console.error("Failed to load shipping bar settings:", error);
  }

  return {
    shop: session.shop,
    settings: savedSettings,
    products,
  };
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  try {
    const formData = await request.formData();
    const rawSettings = formData.get("settings");
    const parsedSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(rawSettings) };

    const thresholdNum = parseFloat(parsedSettings.threshold);
    if (Number.isNaN(thresholdNum) || thresholdNum <= 0) {
      return {
        ok: false,
        error: "Free shipping threshold must be a positive number.",
      };
    }

    const installRes = await admin.graphql(`
      #graphql
      query GetAppInstallationId {
        currentAppInstallation {
          id
        }
      }
    `);
    const installData = await installRes.json();
    const ownerId = installData?.data?.currentAppInstallation?.id;

    if (!ownerId) {
      return { ok: false, error: "Unable to resolve app installation ID." };
    }

    const mutationRes = await admin.graphql(
      `
      #graphql
      mutation SaveShippingGoalSettings($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields {
            id
            namespace
            key
          }
          userErrors {
            field
            message
          }
        }
      }
    `,
      {
        variables: {
          metafields: [
            {
              ownerId,
              namespace: "shipping_goal_bar",
              key: "settings",
              type: "json",
              value: JSON.stringify(parsedSettings),
            },
          ],
        },
      }
    );

    const mutationData = await mutationRes.json();
    const userErrors = mutationData?.data?.metafieldsSet?.userErrors || [];

    if (userErrors.length > 0) {
      return { ok: false, error: userErrors[0].message };
    }

    return { ok: true };
  } catch (error) {
    console.error("Failed to save shipping bar settings:", error);
    return { ok: false, error: "Failed to save settings. Please try again." };
  }
};

export default function FreeShippingBarAdmin() {
  const { shop, settings, products } = useLoaderData();
  const actionData = useActionData();
  const submit = useSubmit();
  const navigation = useNavigation();

  const isSaving = navigation.state === "submitting";
  const [form, setForm] = useState(settings);
  const [showBanner, setShowBanner] = useState(false);
  const [previewStage, setPreviewStage] = useState("progress");

  useEffect(() => {
    if (actionData) {
      setShowBanner(true);
    }
  }, [actionData]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleLinkTypeChange = (newType) => {
    if (newType === "none") {
      setForm((prev) => ({ ...prev, linkType: "none", linkUrl: "" }));
    } else if (newType === "product") {
      const firstHandle =
        form.selectedProductHandle || (products[0]?.value ?? "");
      setForm((prev) => ({
        ...prev,
        linkType: "product",
        selectedProductHandle: firstHandle,
        linkUrl: firstHandle ? `/products/${firstHandle}` : "",
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        linkType: "custom",
        linkUrl: prev.linkUrl || "/collections/all",
      }));
    }
  };

  const handleProductSelect = (handle) => {
    setForm((prev) => ({
      ...prev,
      selectedProductHandle: handle,
      linkUrl: handle ? `/products/${handle}` : "",
    }));
  };

  const applyPreset = (preset) => {
    setForm((prev) => ({
      ...prev,
      bgColor: preset.bgColor,
      textColor: preset.textColor,
      barFillColor: preset.barFillColor,
      btnBgColor: preset.btnBgColor,
      btnTextColor: preset.btnTextColor,
    }));
  };

  const handleSave = () => {
    setShowBanner(false);
    submit({ settings: JSON.stringify(form) }, { method: "post" });
  };

  const themeEditorUrl = `https://${shop}/admin/themes/current/editor?context=apps`;
  const shippingSettingsUrl = `https://${shop}/admin/settings/shipping`;
  const productOptions = [
    { label: "-- Choose a store product --", value: "" },
    ...products,
  ];

  const thresholdNum = Math.max(1, parseFloat(form.threshold) || 50);
  const symbol = form.currencySymbol || "$";
  const halfAmount = (thresholdNum * 0.4).toFixed(2);

  let previewText = "";
  let previewPct = 0;
  if (previewStage === "initial") {
    previewText = (form.initialMessage || "").replace(
      /\{amount\}/g,
      `${symbol}${thresholdNum.toFixed(2)}`
    );
    previewPct = 0;
  } else if (previewStage === "progress") {
    previewText = (form.progressMessage || "").replace(
      /\{amount\}/g,
      `${symbol}${halfAmount}`
    );
    previewPct = 60;
  } else {
    previewText = form.unlockedMessage || "";
    previewPct = 100;
  }

  return (
    <Page
      title="Free Shipping Goal Bar"
      subtitle="Boost average order value with a live cart-synced free shipping progress bar"
      primaryAction={{
        content: isSaving ? "Saving..." : "Save settings",
        onAction: handleSave,
        loading: isSaving,
      }}
      secondaryActions={[
        {
          content: "Enable in Theme Editor",
          url: themeEditorUrl,
          external: true,
        },
        {
          content: "Shipping & Delivery Settings",
          url: shippingSettingsUrl,
          external: true,
        },
      ]}
    >
      <BlockStack gap="500">
        <Banner title="Important: Display banner vs. actual checkout shipping" tone="info">
          <p>
            This app controls the storefront free shipping goal banner only and does not
            automatically modify Shopify shipping rates. Make sure your matching free shipping
            rate is configured in{" "}
            <a href={shippingSettingsUrl} target="_blank" rel="noreferrer">
              Settings &rarr; Shipping and delivery
            </a>
            .
          </p>
        </Banner>

        {showBanner && actionData?.ok && (
          <Banner
            title="Shipping bar settings saved"
            tone="success"
            onDismiss={() => setShowBanner(false)}
          >
            <p>
              Your changes are live. Make sure{" "}
              <strong>Free Shipping Goal Bar</strong> is toggled ON in{" "}
              <a href={themeEditorUrl} target="_blank" rel="noreferrer">
                Theme Editor &rarr; App embeds
              </a>{" "}
              and verify your free shipping rule in{" "}
              <a href={shippingSettingsUrl} target="_blank" rel="noreferrer">
                Shipping &amp; delivery
              </a>
              .
            </p>
          </Banner>
        )}

        {showBanner && actionData?.ok === false && (
          <Banner
            title="Could not save settings"
            tone="critical"
            onDismiss={() => setShowBanner(false)}
          >
            <p>{actionData.error}</p>
          </Banner>
        )}

        {/* Live Storefront Preview */}
        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <InlineStack gap="200" blockAlign="center">
                <Text as="h2" variant="headingMd">
                  Live Storefront Preview
                </Text>
                <Badge tone={form.active ? "success" : "subdued"}>
                  {form.active ? "Active" : "Disabled"}
                </Badge>
              </InlineStack>

              <InlineStack gap="150">
                <Button
                  size="slim"
                  pressed={previewStage === "initial"}
                  onClick={() => setPreviewStage("initial")}
                >
                  Empty cart
                </Button>
                <Button
                  size="slim"
                  pressed={previewStage === "progress"}
                  onClick={() => setPreviewStage("progress")}
                >
                  In progress (60%)
                </Button>
                <Button
                  size="slim"
                  pressed={previewStage === "unlocked"}
                  onClick={() => setPreviewStage("unlocked")}
                >
                  Unlocked (100%)
                </Button>
              </InlineStack>
            </InlineStack>

            <Box
              borderWidth="025"
              borderColor="border"
              borderRadius="200"
              overflowX="hidden"
              overflowY="hidden"
            >
              <div
                style={{
                  backgroundColor: form.bgColor,
                  color: form.textColor,
                  fontSize: `${form.fontSize}px`,
                  padding: "11px 40px 11px 16px",
                  position: "relative",
                  textAlign: "center",
                  opacity: form.active ? 1 : 0.45,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexWrap: "wrap",
                      gap: "10px",
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{previewText}</span>
                    {previewStage !== "unlocked" &&
                      form.linkType !== "none" &&
                      form.linkUrl &&
                      form.ctaText && (
                        <span
                          style={{
                            backgroundColor: form.btnBgColor,
                            color: form.btnTextColor,
                            fontSize: "12px",
                            fontWeight: 700,
                            padding: "3px 12px",
                            borderRadius: "999px",
                            lineHeight: 1.4,
                          }}
                        >
                          {form.ctaText}
                        </span>
                      )}
                  </div>

                  {form.showProgressBar && (
                    <div
                      style={{
                        width: "100%",
                        maxWidth: "360px",
                        height: "6px",
                        backgroundColor: "rgba(255,255,255,0.22)",
                        borderRadius: "999px",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${previewPct}%`,
                          height: "100%",
                          backgroundColor: form.barFillColor,
                          borderRadius: "999px",
                          transition: "width 0.3s ease",
                        }}
                      />
                    </div>
                  )}
                </div>

                {form.dismissible && (
                  <span
                    style={{
                      position: "absolute",
                      right: "14px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      opacity: 0.75,
                      fontSize: "18px",
                    }}
                  >
                    &times;
                  </span>
                )}
              </div>

              <div
                style={{
                  background: "#ffffff",
                  padding: "14px 20px",
                  borderTop: "1px solid #e5e7eb",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  color: "#6b7280",
                  fontSize: "12px",
                }}
              >
                <strong style={{ color: "#111827", fontSize: "14px" }}>
                  YOUR STORE
                </strong>
                <span>Home &nbsp;&nbsp; Catalog &nbsp;&nbsp; Contact</span>
                <span>Cart ({previewStage === "initial" ? 0 : 1})</span>
              </div>
            </Box>
          </BlockStack>
        </Card>

        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Goal &amp; Message Settings
                </Text>

                <Checkbox
                  label="Enable Free Shipping Goal Bar on storefront"
                  checked={form.active}
                  onChange={(val) => updateField("active", val)}
                />

                <InlineStack gap="300" wrap={false}>
                  <Box width="65%">
                    <TextField
                      label="Free shipping threshold"
                      type="number"
                      min="1"
                      value={form.threshold}
                      onChange={(val) => updateField("threshold", val)}
                      helpText="Updates the storefront banner only; set matching shipping rules in Shipping & delivery."
                      autoComplete="off"
                    />
                  </Box>
                  <Box width="35%">
                    <Select
                      label="Currency symbol"
                      options={[
                        { label: "$ (USD/AUD/CAD)", value: "$" },
                        { label: "€ (EUR)", value: "€" },
                        { label: "£ (GBP)", value: "£" },
                        { label: "¥ (JPY/CNY)", value: "¥" },
                      ]}
                      value={form.currencySymbol}
                      onChange={(val) => updateField("currencySymbol", val)}
                    />
                  </Box>
                </InlineStack>

                <TextField
                  label="Empty cart message"
                  value={form.initialMessage}
                  onChange={(val) => updateField("initialMessage", val)}
                  helpText="Use {amount} to insert the shipping threshold."
                  autoComplete="off"
                />

                <TextField
                  label="In-progress message"
                  value={form.progressMessage}
                  onChange={(val) => updateField("progressMessage", val)}
                  helpText="Use {amount} to insert how much more the shopper needs to spend."
                  autoComplete="off"
                />

                <TextField
                  label="Goal unlocked message"
                  value={form.unlockedMessage}
                  onChange={(val) => updateField("unlockedMessage", val)}
                  autoComplete="off"
                />

                <Divider />

                <Select
                  label="Upsell CTA destination (shown before goal is reached)"
                  options={[
                    { label: "No button", value: "none" },
                    { label: "Link to a store product", value: "product" },
                    { label: "Custom URL or collection path", value: "custom" },
                  ]}
                  value={form.linkType}
                  onChange={handleLinkTypeChange}
                />

                {form.linkType === "product" && (
                  <Select
                    label="Select upsell product"
                    options={productOptions}
                    value={form.selectedProductHandle}
                    onChange={handleProductSelect}
                    helpText={
                      form.linkUrl
                        ? `Target URL: ${form.linkUrl}`
                        : "Pick an active product to help customers reach the goal"
                    }
                  />
                )}

                {form.linkType === "custom" && (
                  <TextField
                    label="Destination URL"
                    value={form.linkUrl}
                    onChange={(val) => updateField("linkUrl", val)}
                    placeholder="/collections/all"
                    autoComplete="off"
                  />
                )}

                {form.linkType !== "none" && (
                  <>
                    <TextField
                      label="Button text"
                      value={form.ctaText}
                      onChange={(val) => updateField("ctaText", val)}
                      placeholder="e.g. Shop now"
                      autoComplete="off"
                    />
                    <Checkbox
                      label="Open link in a new tab"
                      checked={form.openInNewTab}
                      onChange={(val) => updateField("openInNewTab", val)}
                    />
                  </>
                )}

                <Divider />

                <BlockStack gap="200">
                  <Checkbox
                    label="Show visual progress bar"
                    checked={form.showProgressBar}
                    onChange={(val) => updateField("showProgressBar", val)}
                  />
                  <Checkbox
                    label="Keep bar sticky at the top when scrolling"
                    checked={form.sticky}
                    onChange={(val) => updateField("sticky", val)}
                  />
                  <Checkbox
                    label="Allow visitors to dismiss the bar"
                    checked={form.dismissible}
                    onChange={(val) => updateField("dismissible", val)}
                  />
                </BlockStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Design &amp; Colors
                </Text>

                <BlockStack gap="200">
                  <Text as="p" variant="bodySm" tone="subdued">
                    Quick color presets
                  </Text>
                  <InlineStack gap="200" wrap>
                    {COLOR_PRESETS.map((preset) => (
                      <Button
                        key={preset.name}
                        size="slim"
                        onClick={() => applyPreset(preset)}
                      >
                        {preset.name}
                      </Button>
                    ))}
                  </InlineStack>
                </BlockStack>

                <Divider />

                <BlockStack gap="300">
                  {COLOR_FIELDS.map(({ key, label }) => (
                    <div
                      key={key}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <Text as="span" variant="bodyMd">
                        {label}
                      </Text>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
                          width: "112px",
                          flexShrink: 0,
                        }}
                      >
                        <input
                          type="color"
                          value={form[key]}
                          onChange={(e) => updateField(key, e.target.value)}
                          style={{
                            width: "32px",
                            height: "32px",
                            border: "1px solid #d1d5db",
                            borderRadius: "6px",
                            cursor: "pointer",
                            padding: "2px",
                            backgroundColor: "#ffffff",
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontFamily: "ui-monospace, monospace",
                            fontSize: "13px",
                            color: "#6b7280",
                          }}
                        >
                          {form[key]}
                        </span>
                      </div>
                    </div>
                  ))}
                </BlockStack>

                <Select
                  label="Font size"
                  options={[
                    { label: "12px (Compact)", value: "12" },
                    { label: "13px (Small)", value: "13" },
                    { label: "14px (Default)", value: "14" },
                    { label: "15px (Medium)", value: "15" },
                    { label: "16px (Large)", value: "16" },
                  ]}
                  value={form.fontSize}
                  onChange={(val) => updateField("fontSize", val)}
                />
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
