import { useEffect, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import { useNicknameClaim } from "../hooks/useNicknameClaim";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";
import { toMillis } from "../utils/hasUnreadNotes";

const Page = styled.div`
  max-width: ${(props) => props.theme.maxWidth};
  margin: 0 auto;
  padding: ${(props) => props.theme.space.xl};
  display: flex;
  flex-direction: column;
  gap: ${(props) => props.theme.space.xl};
`;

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

function ProfilePage() {
  const { t } = useTranslation();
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
  );
}

export default ProfilePage;
