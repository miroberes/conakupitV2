import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import { useLists } from "../contexts/ListsContext";
import { useNicknameClaim } from "../hooks/useNicknameClaim";
import {
  buildBackupPayload,
  InvalidBackupFileError,
  parseBackupFile,
} from "../utils/accountBackup";
import { hasSlugCollision, slugify } from "../utils/slug";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";
import IconButton from "../components/ui/IconButton";
import { BackIcon } from "../components/ui/icons";
import { toMillis } from "../utils/hasUnreadNotes";

const Page = styled.div`
  max-width: ${(props) => props.theme.maxWidth};
  margin: 0 auto;
  padding: ${(props) => props.theme.space.xl};
  display: flex;
  flex-direction: column;
  gap: ${(props) => props.theme.space.xl};
`;

// Mirrors the header row on an open list (ListDetailsPage) so the
// back control looks and sits the same on both pages - here the label
// is shown, not just a tooltip, so the user sees where it leads.
const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 6px 6px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const BackLabel = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.05rem;
  font-weight: 700;
  color: ${(props) => props.theme.colors.text};
`;

// The profile link (UserMenu) passes the route it was opened from as
// `location.state.from`. If that was an open list we recognise, the
// back control names that list and returns straight to it; otherwise
// it falls back to the all-lists view.
function resolveBackTarget(from, lists, t) {
  const segments = (from || "").split("/").filter(Boolean);
  if (segments[0] === "list-editor" && segments.length >= 3) {
    const [, ownerId, listSlug] = segments;
    const list = Object.values(lists || {}).find(
      (l) => l.ownerId === ownerId && l.listSlug === listSlug,
    );
    if (list) {
      return {
        to: from,
        label: t("profile.backToList", { name: list.listName }),
      };
    }
  }
  return { to: "/list-editor", label: t("list.backToAll") };
}

const Card = styled.section`
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  padding: ${(props) => props.theme.space.lg};
`;

const LogoutButtonWrap = styled.span`
  display: inline-block;
  border-radius: ${(props) => props.theme.radius.sm};
  box-shadow: ${(props) => props.theme.shadowSm};
`;

const DangerCard = styled(Card)`
  border-color: ${(props) => props.theme.colors.danger};
  background: ${(props) => props.theme.colors.dangerTint};
`;

const CardTitle = styled.h2`
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.05rem;
  margin: 0 0 ${(props) => props.theme.space.md};
  color: ${(props) => props.theme.colors.text};
`;

const List = styled.ul`
  margin: ${(props) => props.theme.space.sm} 0;
  padding-left: ${(props) => props.theme.space.lg};
  color: ${(props) => props.theme.colors.text};
`;

const ErrorText = styled.p`
  color: ${(props) => props.theme.colors.danger};
`;

const ButtonRow = styled.div`
  display: flex;
  gap: ${(props) => props.theme.space.sm};
  margin-top: ${(props) => props.theme.space.md};
`;

function manifestLine(t, key, entries) {
  if (entries.length === 0) return null;
  return (
    <li>
      {t(key, {
        count: entries.length,
        names: entries.map((e) => e.listName ?? e.name).join(", "),
      })}
    </li>
  );
}

function DeletionPreview({ manifest, loading, t }) {
  if (loading || !manifest) return <Spinner />;
  const { ownedLists, memberOnlyLists, ownCategories } = manifest;
  const nothing =
    ownedLists.length === 0 &&
    memberOnlyLists.length === 0 &&
    ownCategories.length === 0;
  if (nothing) return <p>{t("profile.deleteAccountNothing")}</p>;
  return (
    <List>
      {manifestLine(t, "profile.deleteAccountOwnedLists", ownedLists)}
      {manifestLine(t, "profile.deleteAccountMemberLists", memberOnlyLists)}
      {manifestLine(t, "profile.deleteAccountOwnCategories", ownCategories)}
    </List>
  );
}

function NicknameCard({ profile, t }) {
  const { nickname, setNickname, error, submitting, submit } = useNicknameClaim(
    { initialNickname: profile?.nickname ?? "" },
  );

  return (
    <Card>
      <CardTitle>{t("profile.nicknameTitle")}</CardTitle>
      <p>{t("profile.nicknameCurrent", { nickname: profile?.nickname })}</p>
      <Input
        placeholder={t("nickname.placeholder")}
        value={nickname}
        inputChanged={(e) => setNickname(e.target.value)}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <ButtonRow>
        <Button
          visible
          disabled={submitting || nickname === (profile?.nickname ?? "")}
          clicked={submit}
        >
          {t("profile.nicknameSave")}
        </Button>
      </ButtonRow>
    </Card>
  );
}

function BackupCard({ t }) {
  const { user } = useAuth();
  const {
    lists,
    items,
    itemsListId,
    currentListId,
    otherListsItems,
    restoreList,
    loadingLists,
  } = useLists();
  const { categories, resolveOwnCategoryId, loadingCatalog } = useCatalog();
  const [restoreFile, setRestoreFile] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState(null);
  const [restoreSuccess, setRestoreSuccess] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);

  // Mirrors the guard in ListsContext's unreadNoteItems memo: `items`
  // only reflects `currentListId` once itemsListId confirms it caught
  // up, otherwise fall back to otherListsItems (which covers every
  // other list, including possibly this one mid-switch).
  const itemsByListId = {
    ...otherListsItems,
    ...(currentListId && itemsListId === currentListId
      ? { [currentListId]: items }
      : {}),
  };

  // `lists` is null until the first subscribeToLists snapshot arrives, and
  // each owned list's items only land in itemsByListId once its own
  // per-list subscription has caught up — export before then would
  // silently produce an incomplete or empty backup.
  const ownedListIds = Object.keys(lists || {}).filter(
    (id) => lists[id].ownerId === user.uid,
  );
  const exportReady =
    lists !== null &&
    !loadingLists &&
    !loadingCatalog &&
    ownedListIds.every((id) => id in itemsByListId);

  const handleExport = () => {
    const payload = buildBackupPayload({
      lists,
      items: itemsByListId,
      categories,
      ownerId: user.uid,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `conakupit-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e) => {
    setRestoreFile(e.target.files[0] ?? null);
    setRestoreError(null);
    setRestoreSuccess(null);
  };

  const handleRestore = async () => {
    if (!restoreFile) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const rawText = await restoreFile.text();
      const payload = parseBackupFile(rawText);

      const categoryNameSet = new Set(payload.categories);
      payload.lists.forEach((list) => {
        list.items.forEach((item) => {
          if (item.categoryName) categoryNameSet.add(item.categoryName);
        });
      });
      const categoryNames = [...categoryNameSet];

      // Sequential on purpose, same reasoning as ListEditorPage's
      // acceptSendHandler: resolveOwnCategoryId reads/creates against
      // Firestore, and React's `categories` state won't reflect a
      // just-created category until the next snapshot round-trip, so
      // parallel resolution of the same name would create duplicates.
      const resolvedCategoryIds = new Map();
      for (let i = 0; i < categoryNames.length; i += 1) {
        const name = categoryNames[i];

        const categoryId = await resolveOwnCategoryId(name);
        resolvedCategoryIds.set(name, categoryId);
      }

      // Tracks slugs created earlier in *this* loop, not just what's in
      // `lists`: two lists in the same backup file can share a name, and
      // `lists` won't reflect a list created moments ago in this same
      // loop until the next onSnapshot round-trip (same race as above).
      const usedSlugs = new Set();
      let itemCount = 0;
      for (let i = 0; i < payload.lists.length; i += 1) {
        const list = payload.lists[i];
        const resolvedItems = list.items.map(
          ({ text, categoryName, done }) => ({
            text,
            categoryId: categoryName
              ? resolvedCategoryIds.get(categoryName)
              : null,
            done,
          }),
        );

        const baseSlug = slugify(list.listName);
        let slug = baseSlug;
        let suffix = 2;
        while (hasSlugCollision(lists, user.uid, slug) || usedSlugs.has(slug)) {
          slug = `${baseSlug}-${suffix}`;
          suffix += 1;
        }
        usedSlugs.add(slug);

        await restoreList(list.listName, slug, resolvedItems);
        itemCount += resolvedItems.length;
      }

      setRestoreSuccess({
        listCount: payload.lists.length,
        itemCount,
        categoryCount: categoryNames.length,
      });
      setRestoreFile(null);
      setFileInputKey((k) => k + 1);
    } catch (err) {
      if (err instanceof InvalidBackupFileError) {
        setRestoreError(t("profile.backupRestoreInvalidFile"));
      } else {
        setRestoreError(t("profile.backupRestoreFailed"));
      }
    } finally {
      setRestoring(false);
    }
  };

  return (
    <Card>
      <CardTitle>{t("profile.backupTitle")}</CardTitle>
      <p>{t("profile.backupIntro")}</p>
      <ButtonRow>
        <Button visible disabled={!exportReady} clicked={handleExport}>
          {t("profile.backupExport")}
        </Button>
      </ButtonRow>
      <Input
        key={fileInputKey}
        type="file"
        accept="application/json"
        inputChanged={handleFileChange}
      />
      {restoreError && <ErrorText>{restoreError}</ErrorText>}
      {restoreSuccess && (
        <p>{t("profile.backupRestoreSuccess", restoreSuccess)}</p>
      )}
      <ButtonRow>
        <Button
          visible
          disabled={!restoreFile || restoring}
          clicked={handleRestore}
        >
          {t("profile.backupRestore")}
        </Button>
      </ButtonRow>
    </Card>
  );
}

function ProfilePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { lists } = useLists();
  const {
    user,
    profile,
    logout,
    deletionManifest,
    loadingDeletionManifest,
    loadDeletionManifest,
    deletingAccount,
    deleteAccountError,
    deleteAccount,
    cancelDeletion,
  } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState("");

  const backTarget = useMemo(
    () => resolveBackTarget(location.state?.from, lists, t),
    [location.state, lists, t],
  );

  const requestedAt = profile?.accountDeletionRequestedAt;
  const allDataDeleted = profile?.allDataDeleted;

  useEffect(() => {
    if (requestedAt && !allDataDeleted) {
      loadDeletionManifest();
    }
    // Only re-run when the resume view's own gating condition changes, not
    // on every loadDeletionManifest identity change (it's not memoized).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedAt, allDataDeleted]);

  if (!user) return null;

  const openConfirm = () => {
    setConfirmOpen(true);
    loadDeletionManifest();
  };

  return (
    <>
      <HeaderRow>
        <IconButton
          icon={BackIcon}
          altName={backTarget.label}
          clicked={() => navigate(backTarget.to)}
        />
        <BackLabel>{backTarget.label}</BackLabel>
      </HeaderRow>
      <Page>
        <Card>
          <CardTitle>{t("profile.accountInfo")}</CardTitle>
          <p>{t("profile.email", { email: user.email })}</p>
          <LogoutButtonWrap>
            <Button visible btnType="ghost" clicked={logout}>
              {t("profile.logout")}
            </Button>
          </LogoutButtonWrap>
        </Card>

        <NicknameCard profile={profile} t={t} />

        <BackupCard t={t} />

        <DangerCard>
          <CardTitle>{t("profile.dangerZone")}</CardTitle>

          {deleteAccountError && <ErrorText>{deleteAccountError}</ErrorText>}

          {allDataDeleted ? (
            <>
              <p>{t("profile.dataAlreadyDeletedTitle")}</p>
              <p>
                {t("profile.dataAlreadyDeletedBody", {
                  date: profile.dataDeletedAt
                    ? new Date(toMillis(profile.dataDeletedAt)).toLocaleString()
                    : "",
                })}
              </p>
              <Input
                type="password"
                placeholder={t("profile.passwordConfirmLabel")}
                value={password}
                inputChanged={(e) => setPassword(e.target.value)}
              />
              <ButtonRow>
                <Button
                  visible
                  btnType="warning"
                  disabled={deletingAccount || password.length === 0}
                  clicked={() => deleteAccount(password)}
                >
                  {t("profile.finishDeleteAccount")}
                </Button>
              </ButtonRow>
            </>
          ) : requestedAt ? (
            <>
              <p>{t("profile.deleteAccountInProgress")}</p>
              <DeletionPreview
                manifest={deletionManifest}
                loading={loadingDeletionManifest}
                t={t}
              />
              <Input
                type="password"
                placeholder={t("profile.passwordConfirmLabel")}
                value={password}
                inputChanged={(e) => setPassword(e.target.value)}
              />
              <ButtonRow>
                <Button
                  visible
                  btnType="ghost"
                  disabled={deletingAccount}
                  clicked={cancelDeletion}
                >
                  {t("profile.cancelDeletion")}
                </Button>
                <Button
                  visible
                  btnType="warning"
                  disabled={deletingAccount || password.length === 0}
                  clicked={() => deleteAccount(password)}
                >
                  {t(
                    deleteAccountError
                      ? "profile.retryDeletion"
                      : "profile.resumeDeletion",
                  )}
                </Button>
              </ButtonRow>
            </>
          ) : !confirmOpen ? (
            <>
              <Input
                type="password"
                placeholder={t("profile.passwordConfirmLabel")}
                value={password}
                inputChanged={(e) => setPassword(e.target.value)}
              />
              <ButtonRow>
                <Button
                  visible
                  btnType="warning"
                  disabled={password.length === 0}
                  clicked={openConfirm}
                >
                  {t("profile.deleteAccountButton")}
                </Button>
              </ButtonRow>
            </>
          ) : (
            <>
              <p>{t("profile.deleteAccountIntro")}</p>
              <DeletionPreview
                manifest={deletionManifest}
                loading={loadingDeletionManifest}
                t={t}
              />
              <Input
                type="password"
                placeholder={t("profile.passwordConfirmLabel")}
                value={password}
                inputChanged={(e) => setPassword(e.target.value)}
              />
              <ButtonRow>
                <Button
                  visible
                  btnType="ghost"
                  clicked={() => setConfirmOpen(false)}
                >
                  {t("profile.deleteAccountCancel")}
                </Button>
                <Button
                  visible
                  btnType="warning"
                  disabled={deletingAccount || password.length === 0}
                  clicked={() => deleteAccount(password)}
                >
                  {t("profile.deleteAccountConfirm")}
                </Button>
              </ButtonRow>
            </>
          )}
        </DangerCard>
      </Page>
    </>
  );
}

export default ProfilePage;
